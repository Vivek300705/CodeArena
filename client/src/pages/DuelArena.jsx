import { useState, useEffect, useCallback, useRef } from 'react';
import { useSEO } from '../hooks/useSEO.js';
import { useParams, useNavigate } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Send, Clock, Cpu, CheckCircle, XCircle, AlertCircle, Code2, Terminal, Loader2, Zap, Swords, Ban, Shield
} from 'lucide-react';
import { getDuel, triggerPowerup, cancelDuel } from '../services/duelService.js';
import { submitCode, getSubmissionById } from '../services/problemService.js';
import { useSocket } from '../hooks/useSocket.js';
import { socketService } from '../services/socketService.js';
import { useAuthStore } from '../store/useAuthStore.js';
import ForgeButton from '../components/ForgeButton.jsx';
import { judgedLanguages, starterCode } from '../utils/languages.js';
import DifficultyBadge from '../components/DifficultyBadge.jsx';
import toast from 'react-hot-toast';
import ConfirmModal from '../components/ui/ConfirmModal.jsx';

const LANGUAGES = [
  { id: 'javascript', name: 'JavaScript (Node.js)' },
  { id: 'python',     name: 'Python 3' },
  { id: 'cpp',        name: 'C++ 17' },
  { id: 'java',       name: 'Java' },
];

const DEFAULT_CODE = {
  javascript: '// forge your solution here\n',
  python:     '# forge your solution here\n',
  cpp:        '// forge your solution here\n',
  java:       '// forge your solution here\n',
};

const VERDICT_STYLE = {
  Accepted:            { color: 'text-[var(--forge-green)]', icon: <CheckCircle className="w-5 h-5" /> },
  'Wrong Answer':      { color: 'text-[var(--forge-red)]',   icon: <XCircle className="w-5 h-5" /> },
  'Runtime Error':     { color: 'text-[var(--forge-red)]',   icon: <AlertCircle className="w-5 h-5" /> },
  'Time Limit Exceeded': { color: 'text-[var(--forge-yellow)]', icon: <Clock className="w-5 h-5" /> },
};

function Countdown({ endsAt, onEnd }) {
  const [left, setLeft] = useState(() => Math.max(0, new Date(endsAt) - Date.now()));
  const isOver = left === 0;

  useEffect(() => {
    if (isOver) {
      onEnd();
      return;
    }
    const timer = setInterval(() => setLeft(Math.max(0, new Date(endsAt) - Date.now())), 1000);
    return () => clearInterval(timer);
  }, [endsAt, isOver, onEnd]);

  const seconds = Math.ceil(left / 1000);
  return <>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</>;
}

export default function DuelArena() {
  useSEO({ title: 'Duel', description: 'Battle against another coder in real-time.'});
  const { id } = useParams();
  const user = useAuthStore((state) => state.user);
  const userId = user?._id || user?.id;
  const navigate = useNavigate();
  
  const [duelData, setDuelData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeProblemIndex, setActiveProblemIndex] = useState(0);
  
  const [cancelConfirm, setCancelConfirm] = useState(false);

  // Scoreboard state
  const [scores, setScores] = useState({});
  const [endsAt, setEndsAt] = useState(null);

  // Editor State
  const [chosenLanguage, setLanguage] = useState('javascript');
  const [codes, setCodes] = useState({});

  const activeProblem = duelData?.problems[activeProblemIndex]?.problem;
  const languages = judgedLanguages(LANGUAGES, activeProblem);
  const language = (languages.find(l => l.id === chosenLanguage) ?? languages[0]).id;
  const codeKey = `${activeProblem?._id}:${language}`;
  const currentCode = codes[codeKey] ?? "";

  useEffect(() => {
    if (activeProblem && codes[codeKey] === undefined) {
      setCodes(prev => ({ ...prev, [codeKey]: starterCode(activeProblem, language) ?? DEFAULT_CODE[language] }));
    }
  }, [activeProblem, language, codes, codeKey]);

  const handleLanguageChange = (e) => {
    setLanguage(e.target.value);
  };

  // Submission State
  const [submissionId, setSubmissionId] = useState(null);
  const submissionIdRef = useRef(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [verdict, setVerdict] = useState(null);
  const [submitError, setSubmitError] = useState(null);

  const loadDuel = useCallback(async () => {
    try {
      const { duel, activeState, endsAt } = await getDuel(id);
      const newScores = {};
      duel.players.forEach(p => {
        if (p.user) newScores[p.user._id] = p.score;
      });
      if (duel.status === 'active' && activeState) {
        newScores[activeState.player1] = parseInt(activeState.score1 || 0);
        newScores[activeState.player2] = parseInt(activeState.score2 || 0);
      }
      setDuelData(duel);
      setScores(newScores);
      setEndsAt(endsAt);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useSocket((data) => {
    if (!submissionIdRef.current || data.submissionId !== submissionIdRef.current) return;
    setVerdict(data);
    setIsSubmitting(false);
  });

  useEffect(() => {
    if (!userId) return;
    const socket = socketService.connect();

    // Runs on every (re)connect: the server forgets rooms, and events may have been missed.
    const join = () => {
      socket.emit('join_duel', id);
      loadDuel();
    };
    const onScore = (data) => setScores(prev => ({ ...prev, [data.userId]: data.newScore }));
    const onCancelled = () => {
      toast.error('Match has been cancelled.');
      navigate('/duel');
    };

    loadDuel();
    if (socket.connected) socket.emit('join_duel', id);
    socket.on('connect', join);
    socket.on('match:start', loadDuel);
    socket.on('duel_ended', loadDuel);
    socket.on('duel_score_update', onScore);
    socket.on('duel_cancelled', onCancelled);

    return () => {
      socket.off('connect', join);
      socket.off('match:start', loadDuel);
      socket.off('duel_ended', loadDuel);
      socket.off('duel_score_update', onScore);
      socket.off('duel_cancelled', onCancelled);
    };
  }, [id, userId, loadDuel, navigate]);

  // Polling fallback
  useEffect(() => {
    if (!isSubmitting || !submissionIdRef.current) return;
    const intervalId = setInterval(async () => {
      try {
        const sub = await getSubmissionById(submissionIdRef.current);
        if (sub && (sub.status === 'completed' || sub.status === 'failed')) {
          setVerdict(sub);
          setIsSubmitting(false);
          clearInterval(intervalId);
        }
      } catch (e) { }
    }, 3000);
    return () => clearInterval(intervalId);
  }, [isSubmitting, submissionId]);

  const handleSubmit = async () => {
    if (!activeProblem) return;

    setIsSubmitting(true);
    setVerdict(null);
    setSubmitError(null);
    try {
      const submission = await submitCode({
        problemId: activeProblem._id,
        code: currentCode,
        language: language === 'javascript' ? 'node' : language,
      });
      submissionIdRef.current = submission._id;
      setSubmissionId(submission._id);
    } catch (err) {
      setSubmitError(err.response?.data?.message || 'Transmission failed. Engine overloaded.');
      setIsSubmitting(false);
    }
  };

  const handleUsePowerup = async (type) => {
    try {
      await triggerPowerup(id, type);
    } catch (err) {
      console.error(err);
    }
  };

  const executeCancelDuel = async () => {
    setCancelConfirm(false);
    try {
       await cancelDuel(id);
       navigate("/duel");
    } catch (err) {
       console.error(err);
       toast.error(err.response?.data?.message || "Failed to abort match.");
    }
  };

  if (loading) return (
    <div className="h-[calc(100vh-64px)] bg-[var(--forge-bg)] flex items-center justify-center font-mono text-[var(--forge-ember)]">
      <Loader2 className="w-8 h-8 animate-spin" />
    </div>
  );
  if (!duelData) return (
    <div className="h-[calc(100vh-64px)] bg-[var(--forge-bg)] flex items-center justify-center font-mono text-[var(--forge-red)]">
      ARENA SIGNATURE NOT FOUND
    </div>
  );

  const opponents = duelData.players.map(p => p.user);
  const me = duelData.players.find(p => p.user?._id === userId);
  const isPending = duelData.status === 'pending';
  const isActive = duelData.status === 'active';
  const isOver = duelData.status === 'completed';
  const canPlay = isActive && Boolean(me);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(id);
      toast.success('Match code copied.');
    } catch {
      toast.error('Could not copy. Select the code and copy it yourself.');
    }
  };

  if (isPending) return (
    <div className="min-h-[calc(100vh-64px)] bg-[var(--forge-bg)] flex flex-col items-center justify-center gap-6 px-4 text-center font-ui">
      <Loader2 className="w-8 h-8 animate-spin text-[var(--forge-ember)]" />
      <h1 className="text-3xl font-black font-display uppercase tracking-wider text-[var(--forge-white)]">Waiting for an opponent</h1>
      <p className="max-w-md text-[var(--forge-steel)]">
        Send this code to your opponent. They enter it under Intercept Match on the Duel page, and the match starts for both of you.
      </p>
      <code className="px-4 py-3 border border-[var(--forge-border)] bg-[var(--forge-panel)] text-[var(--forge-white)] break-all">{id}</code>
      <div className="flex gap-4">
        <ForgeButton onClick={copyCode} variant="primary" className="px-6 py-3">Copy code</ForgeButton>
        {me && <ForgeButton onClick={executeCancelDuel} variant="secondary" className="px-6 py-3">Cancel match</ForgeButton>}
      </div>
    </div>
  );

  return (
    <div className="md:h-[calc(100vh-64px)] flex flex-col md:flex-row bg-[var(--forge-bg)] font-ui md:overflow-hidden">
      
      {/* ── LEFT PANEL: ARENA STATUS & PROBLEM ── */}
      <div className="w-full md:w-[40%] flex flex-col border-r border-[var(--forge-border)] bg-[var(--forge-panel)] z-10 relative">
        
        {/* Scoreboard Header */}
        <div className="p-4 border-b border-[var(--forge-border)] bg-[var(--forge-bg)] grid grid-cols-3 gap-4 items-center relative overflow-hidden">
          <div className="absolute top-0 right-1/2 w-64 h-32 bg-[var(--forge-ember)] blur-[80px] opacity-10 pointer-events-none" />
          
          <div className="text-center bg-[#11161B] p-3 border border-[var(--forge-ember)]/30 relative shadow-[inset_0_0_15px_rgba(249,115,22,0.05)]">
            <div className="text-[10px] uppercase font-black tracking-widest text-[var(--forge-steel)] truncate mb-1">{opponents[0]?.username || "P1"}</div>
            <div className="text-3xl font-black font-display text-[var(--forge-ember)] drop-shadow-[0_0_10px_var(--forge-glow)]">{scores[opponents[0]?._id] || 0}</div>
          </div>
          
          <div className="flex flex-col items-center justify-center">
            <Swords className="w-8 h-8 text-[var(--forge-red)] mb-1 drop-shadow-[0_0_8px_var(--forge-red)]" />
            <span className="text-[10px] text-[var(--forge-steel)] font-black uppercase tracking-widest font-display">
              {isActive && endsAt ? <Countdown endsAt={endsAt} onEnd={loadDuel} /> : 'VS'}
            </span>
          </div>

          <div className="text-center bg-[#11161B] p-3 border border-[#3b82f6]/30 relative shadow-[inset_0_0_15px_rgba(59,130,246,0.05)]">
            <div className="text-[10px] uppercase font-black tracking-widest text-[var(--forge-steel)] truncate mb-1">
              {opponents[1]?.username || "Awaiting..."}
            </div>
            <div className="text-3xl font-black font-display text-[#3b82f6] drop-shadow-[0_0_10px_rgba(59,130,246,0.5)]">
              {opponents[1] ? (scores[opponents[1]?._id] || 0) : "-"}
            </div>
          </div>
        </div>

        {!isActive && (
          <div role="status" className="p-4 border-b border-[var(--forge-border)] text-center font-bold text-[var(--forge-white)]">
            {!isOver ? 'This match was cancelled.' : !duelData.winner ? 'The match ended in a draw.'
              : duelData.winner === userId ? 'You won the match!'
              : `${opponents.find(p => p?._id === duelData.winner)?.username || 'Your opponent'} won the match.`}
            {isOver && me && <span className="ml-2 font-mono text-[var(--forge-steel)]">ELO {me.ratingChange > 0 ? '+' : ''}{me.ratingChange}</span>}
          </div>
        )}

        {/* Problem Tabs */}
        <div className="flex border-b border-[var(--forge-border)] bg-[#0C1015]">
          {duelData.problems.map((p, i) => (
            <button
              key={p.problem._id}
              onClick={() => setActiveProblemIndex(i)}
              className={`flex-1 py-3 text-xs font-bold tracking-widest uppercase transition-colors border-r border-[var(--forge-border)] last:border-0 ${
                i === activeProblemIndex 
                  ? 'bg-[#11161B] text-[var(--forge-white)] border-b-2 border-b-[var(--forge-ember)]' 
                  : 'text-[var(--forge-steel)] hover:bg-[#14181D] hover:text-[var(--forge-white)]'
              }`}
            >
              PRB_{i+1}
            </button>
          ))}
        </div>

        {/* Problem Body */}
        <div className="flex-1 overflow-y-auto p-6 md:p-8 custom-scrollbar">
          {activeProblem ? (
            <>
              <h1 className="text-3xl font-display font-black text-[var(--forge-white)] mb-4">{activeProblem.title}</h1>
              <div className="flex gap-3 mb-6 pb-6 border-b border-[var(--forge-border)]">
                <DifficultyBadge difficulty={activeProblem.difficulty?.toUpperCase()} />
                {(activeProblem.tags || []).map(tag => (
                  <span key={tag} className="text-[10px] px-2.5 py-1 text-[var(--forge-steel)] bg-[#0C1015] border border-[var(--forge-border)] font-mono tracking-wider">
                    {tag}
                  </span>
                ))}
              </div>

              <div className="prose prose-invert max-w-none text-zinc-300 font-ui text-base leading-relaxed">
                {(activeProblem.description || '').split('\n\n').map((paragraph, i) => (
                    <p key={i} className="mb-4">{paragraph}</p>
                ))}

                {(activeProblem.examples || []).length > 0 && (
                  <div className="mt-10 space-y-6">
                    <h3 className="text-[var(--forge-white)] font-bold text-lg uppercase tracking-widest font-display">Examples</h3>
                    {activeProblem.examples.map((ex, i) => (
                      <div key={i} className="bg-[#0A0D11] border-l-2 border-[var(--forge-border)] p-5 font-mono text-sm shadow-inner relative overflow-hidden group">
                         <div className="absolute left-0 top-0 bottom-0 w-[2px] bg-[var(--forge-ember)] opacity-0 group-hover:opacity-100 transition-opacity" />
                         <div className="mb-3"><span className="text-[var(--forge-dim)]">input: </span><span className="text-[var(--forge-white)]">{ex.input}</span></div>
                         <div className="mb-3"><span className="text-[var(--forge-dim)]">output: </span><span className="text-[var(--forge-green)] drop-shadow-[0_0_8px_var(--forge-green)] font-bold">{ex.output}</span></div>
                         {ex.explanation && <div><span className="text-[var(--forge-dim)]">explain: </span><span className="text-[var(--forge-steel)] font-sans">{ex.explanation}</span></div>}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-4 mt-10 pt-6 border-t border-[var(--forge-border)]">
                <div className="flex items-center gap-3">
                  <Clock className="text-[var(--forge-dim)] w-4 h-4" />
                  <span className="text-[var(--forge-steel)] font-mono text-xs">Limit: {activeProblem?.timeLimit || 1}s</span>
                </div>
                <div className="flex items-center gap-3">
                  <Cpu className="text-[var(--forge-dim)] w-4 h-4" />
                  <span className="text-[var(--forge-steel)] font-mono text-xs">Mem: {activeProblem?.memoryLimit || 256}MB</span>
                </div>
              </div>
            </>
          ) : (
            <div className="text-[var(--forge-dim)] text-center py-20 font-mono">
              TARGET_DATA_CORRUPTED
            </div>
          )}

          {/* Powerups */}
          <div className="mt-10 pt-8 border-t border-[var(--forge-border)]">
             <h3 className="text-[10px] font-black tracking-widest text-[var(--forge-dim)] mb-4 uppercase font-display">Combat Utilities</h3>
             <div className="flex gap-3">
                 <button onClick={() => handleUsePowerup('freeze')} className="flex items-center gap-2 px-4 py-2 border border-[#0ea5e9]/30 bg-[#0ea5e9]/10 text-[#0ea5e9] hover:bg-[#0ea5e9]/20 transition-colors shadow-[0_0_10px_rgba(14,165,233,0.15)] font-mono text-sm uppercase tracking-wider">
                   <Shield className="w-4 h-4" /> Jam Sensor
                 </button>
                 <button onClick={() => handleUsePowerup('hint')} className="flex items-center gap-2 px-4 py-2 border border-[var(--forge-ember)]/30 bg-[var(--forge-ember)]/10 text-[var(--forge-ember)] hover:bg-[var(--forge-ember)]/20 transition-colors shadow-[0_0_10px_rgba(249,115,22,0.15)] font-mono text-sm uppercase tracking-wider">
                   <Zap className="w-4 h-4" /> Overclock
                 </button>
             </div>
          </div>
        </div>
      </div>

      {/* ── RIGHT PANEL: EDITOR ── */}
      <div className="w-full h-[75vh] md:h-auto md:w-[60%] flex flex-col relative bg-[#0D1117]">
        
        {/* Editor Toolbar */}
        <div className="min-h-16 shrink-0 py-2 border-b border-[var(--forge-border)] bg-[var(--forge-bg)] flex flex-wrap items-center justify-between gap-2 px-6 z-10 shadow-md">
          <div className="flex items-center gap-4">
            <Code2 className="w-5 h-5 text-[var(--forge-ember)] drop-shadow-[0_0_5px_var(--forge-glow)]" />
            <select
              value={language}
              onChange={handleLanguageChange}
              className="bg-transparent text-sm font-bold font-mono outline-none text-[var(--forge-white)] cursor-pointer py-1 border-b-2 border-transparent focus:border-[var(--forge-ember)] transition-colors"
            >
              {languages.map(lang => (
                <option key={lang.id} value={lang.id} className="bg-[#11161B] text-white py-2">{lang.name}</option>
              ))}
            </select>
            <div className="h-6 w-px bg-[var(--forge-border)] mx-2" />
            <button
               onClick={copyCode}
               className="flex items-center gap-2 px-3 py-1 bg-[#140b08] text-[var(--forge-steel)] hover:text-[var(--forge-white)] font-mono text-xs uppercase tracking-widest transition-colors border border-[var(--forge-ember)]/30 shadow-inner"
            >
               SIG: <span className="text-[var(--forge-white)]">{id.substring(0, 8)}</span>
            </button>
          </div>
          
          {canPlay && <ForgeButton 
            onClick={() => setCancelConfirm(true)}
            variant="secondary"
            className="flex items-center gap-2 px-4 py-1.5 border-[var(--forge-red)]/50 text-[var(--forge-red)] hover:bg-[var(--forge-red)]/10 hover:text-[var(--forge-red)] font-mono text-xs uppercase shadow-none"
          >
            <Ban className="w-3.5 h-3.5" /> Abort
          </ForgeButton>}
        </div>

        {/* Workspace */}
        <div className="flex-1 relative">
          <Editor
            height="100%"
            language={language}
            theme="vs-dark"
            value={currentCode}
            onChange={(val) => setCodes(prev => ({ ...prev, [codeKey]: val }))}
            options={{
              minimap: { enabled: false },
              fontSize: 15,
              fontFamily: "'Space Mono', 'Fira Code', monospace",
              fontLigatures: true,
              lineHeight: 26,
              padding: { top: 24, bottom: 24 },
              scrollBeyondLastLine: false,
              smoothScrolling: true,
              cursorBlinking: 'smooth',
              cursorWidth: 3,
              renderLineHighlight: 'all',
              wordWrap: 'on'
            }}
            loading={<div className="flex items-center justify-center h-full text-[var(--forge-dim)] font-mono animate-pulse">Initializing execution runtime...</div>}
          />
        </div>

        {/* Forge Console */}
        <div className="h-[220px] shrink-0 border-t border-[var(--forge-border)] bg-[var(--forge-panel)] flex flex-col font-mono text-sm">
          <div className="flex items-center justify-between px-6 py-2 border-b border-[var(--forge-border)] bg-[#11161B]">
            <div className="text-[10px] uppercase font-black tracking-widest text-[var(--forge-steel)]">Output Terminal</div>
          </div>
          
          <div className="flex-1 p-6 overflow-y-auto">
            <AnimatePresence mode="wait">
              {isSubmitting ? (
                <motion.div key="submitting" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center text-[var(--forge-ember)] gap-3">
                  <Loader2 className="w-4 h-4 animate-spin" /> 
                  <span className="uppercase tracking-widest text-xs font-bold">Executing combat payload...</span>
                </motion.div>
              ) : submitError ? (
                <motion.div key="err" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-[var(--forge-red)] text-xs border-l-2 border-[var(--forge-red)] pl-3">
                  [SYS_ERR] {submitError}
                </motion.div>
              ) : verdict ? (
                <motion.div key="verdict" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} className="space-y-4">
                  <div className={`font-black text-xl uppercase tracking-widest flex items-center gap-3 ${VERDICT_STYLE[verdict.verdict]?.color || 'text-[var(--forge-white)]'}`}>
                    {VERDICT_STYLE[verdict.verdict]?.icon}
                    {verdict.verdict}
                  </div>
                  {verdict.error && (
                    <div className="p-3 bg-[#1A1010] border border-[var(--forge-red)]/30 text-[var(--forge-red)] text-xs overflow-x-auto">
                      <pre>{verdict.error}</pre>
                    </div>
                  )}
                  {verdict.runtime && (
                    <div className="text-[10px] uppercase text-[var(--forge-steel)] tracking-widest">
                      Runtime Optimization: <span className="text-[var(--forge-white)]">{verdict.runtime}ms</span>
                    </div>
                  )}
                </motion.div>
              ) : (
                <div className="text-[var(--forge-dim)] text-xs">
                  Awaiting instruction payload...
                </div>
              )}
            </AnimatePresence>
          </div>

          <div className="p-4 pr-24 border-t border-[var(--forge-border)] bg-[#0C1015] flex justify-end">
            <ForgeButton 
              onClick={handleSubmit} 
              disabled={isSubmitting || !activeProblem || !canPlay}
              variant="primary"
              className="px-8 py-2 font-black shadow-[0_0_15px_var(--forge-glow)] flex items-center gap-2"
            >
              <Send className="w-4 h-4" /> [ DEPLOY ]
            </ForgeButton>
          </div>
        </div>
      </div>

      <ConfirmModal
        isOpen={cancelConfirm}
        title="Abandon Match?"
        message="Are you sure you want to abort your connection? You will forfeit arena points and lose the duel."
        confirmText="Forfeit"
        cancelText="Resume"
        onConfirm={executeCancelDuel}
        onCancel={() => setCancelConfirm(false)}
        danger={true}
      />
    </div>
  );
}
