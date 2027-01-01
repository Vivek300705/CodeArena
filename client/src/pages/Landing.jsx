import React, { useEffect, useState, useRef } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import Hero3D from '../components/Hero3D.jsx';
import CountUp from '../components/CountUp.jsx';
import ForgeCard from '../components/ForgeCard.jsx';
import ForgeButton from '../components/ForgeButton.jsx';
import { useSEO } from '../hooks/useSEO.js';
import { useAuthStore } from '../store/useAuthStore.js';
import { getProblemCount } from '../services/problemService.js';
import { getLeaderboard } from '../services/leaderboardService.js';

// Typewriter hook
function useTypewriter(words, typeSpeed = 80, deleteSpeed = 50, delay = 2000) {
  const [text, setText] = useState('');
  const [wordIndex, setWordIndex] = useState(0);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    const currentWord = words[wordIndex];
    let timeout;
    
    if (isDeleting) {
      if (text === '') {
        setIsDeleting(false);
        setWordIndex((prev) => (prev + 1) % words.length);
        timeout = setTimeout(() => {}, 500);
      } else {
        timeout = setTimeout(() => {
          setText(text.slice(0, -1));
        }, deleteSpeed);
      }
    } else {
      if (text === currentWord) {
        timeout = setTimeout(() => {
          setIsDeleting(true);
        }, delay);
      } else {
        timeout = setTimeout(() => {
          setText(currentWord.slice(0, text.length + 1));
        }, typeSpeed);
      }
    }

    return () => clearTimeout(timeout);
  }, [text, isDeleting, wordIndex, words, typeSpeed, deleteSpeed, delay]);

  return text;
}

const BADGES = ['👑', '🥈', '🥉'];

export default function Landing() {
  useSEO({
    title: 'CodeArena | Real-Time 1v1 Coding Battles',
    description: "Challenge developers worldwide in real-time coding battles. Climb the ELO leaderboard, get AI feedback, and sharpen your skills. Free to join.",
    exact: true
  });
  const { isAuthenticated } = useAuthStore();
  const [problemCount, setProblemCount] = useState(0);
  const [leaders, setLeaders] = useState([]);

  // Live figures only: each section stays hidden if its request fails or returns nothing.
  useEffect(() => {
    getProblemCount().then(setProblemCount).catch(() => {});
    getLeaderboard().then((res) => setLeaders((res.data || []).slice(0, 5))).catch(() => {});
  }, []);
  
  const typeText = useTypewriter([
    "FORGE YOUR SKILLS.",
    "DOMINATE THE LEADERBOARD.",
    "COMPETE. CONQUER. CODE."
  ]);

  // Use GSAP for scroll animations
  useEffect(() => {
    if (window.gsap && window.ScrollTrigger) {
      window.gsap.registerPlugin(window.ScrollTrigger);
      
      // Stagger Feature Cards
      window.gsap.fromTo('.feature-card', 
        { opacity: 0, y: 30, scale: 0.97 }, 
        { 
          opacity: 1, y: 0, scale: 1, duration: 0.8, stagger: 0.15, ease: 'power3.out',
          scrollTrigger: { trigger: '.features-section', start: 'top 80%' }
        }
      );
    }
  }, []);

  return (
    <div className="relative min-h-screen bg-[var(--forge-bg)] text-[var(--forge-white)] font-ui overflow-hidden">
      
      {/* 1. HERO SECTION */}
      <section className="relative w-full h-screen flex flex-col items-center justify-center overflow-hidden">
        <Hero3D />
        
        {/* Subtle animated grid background handled primarily in Hero3D, but adding radial gradient for depth */}
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_0%,var(--forge-bg)_80%)] z-0 pointer-events-none" />
        
        <div className="relative z-10 flex flex-col items-center text-center px-4 max-w-5xl mx-auto">
          {/* Glitch Animated Hero Text */}
          <h1 className="text-[12vw] md:text-[8vw] font-black font-display tracking-tight leading-none mb-6 relative">
            <span className="text-transparent" style={{ WebkitTextStroke: '2px var(--forge-white)' }}>
              CODE
            </span>
            <span className="text-[var(--forge-ember)] relative drop-shadow-[0_0_20px_var(--forge-ember)] mix-blend-screen glitched-text line-glitch">
              ARENA
            </span>
          </h1>

          {/* Typewriter */}
          <div className="h-8 mb-12">
            <p className="font-mono text-[var(--forge-steel)] text-lg md:text-2xl tracking-widest uppercase">
              {typeText}<span className="animate-pulse">_</span>
            </p>
          </div>

          {/* CTAs */}
          <div className="flex flex-col sm:flex-row gap-6 mt-4 items-center justify-center">
            {!isAuthenticated ? (
              <>
                <Link to="/register">
                  <ForgeButton variant="primary" className="text-lg py-4 px-10 shadow-[0_0_20px_var(--forge-glow)] scale-100 hover:scale-[1.02] transform">
                    [ ENTER THE ARENA ]
                  </ForgeButton>
                </Link>
                <Link to="/problems">
                  <ForgeButton variant="secondary" className="text-lg py-4 px-10">
                    [ VIEW PROBLEMS ]
                  </ForgeButton>
                </Link>
              </>
            ) : (
              <Link to="/problems">
                <ForgeButton variant="primary" className="text-lg py-4 px-10 shadow-[0_0_20px_var(--forge-glow)] scale-100 hover:scale-[1.02] transform">
                  [ VIEW PROBLEMS ]
                </ForgeButton>
              </Link>
            )}
          </div>
        </div>

        {/* CSS for Glitch */}
        <style dangerouslySetInnerHTML={{__html: `
          @keyframes line-glitch {
            0% { clip-path: inset(0 0 0 0); }
            4% { clip-path: inset(20% 0 60% 0); transform: translateX(-4px); }
            8% { clip-path: inset(80% 0 10% 0); transform: translateX(4px); }
            12% { clip-path: inset(0 0 0 0); transform: translateX(0); }
            100% { clip-path: inset(0 0 0 0); transform: translateX(0); }
          }
          .line-glitch {
            animation: line-glitch 5s infinite linear alternate-reverse;
          }
        `}} />
      </section>

      {/* 2. STATS STRIP */}
      {problemCount > 0 && (
        <div className="w-full border-y border-[var(--forge-border)] bg-[var(--forge-surface)] py-4 relative z-10 text-center text-sm md:text-base tracking-widest font-mono text-[var(--forge-steel)] uppercase">
          ⚔ <CountUp end={problemCount} suffix=" Problems" />
        </div>
      )}

      {/* 3. FEATURE CARDS */}
      <section className="features-section py-32 px-6 relative z-10 max-w-7xl mx-auto">
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Card 1: Taller */}
          <ForgeCard className="feature-card lg:col-span-6 lg:row-span-2 min-h-[460px] p-10 relative overflow-hidden flex flex-col justify-end border-t-2 border-t-[var(--forge-ember)] hover:bg-[linear-gradient(to_bottom,rgba(255,107,53,0.05),transparent)]">
            <div className="absolute -top-10 -right-4 font-display text-[20vw] lg:text-[15vw] leading-none text-[var(--forge-white)] opacity-[0.03] select-none pointer-events-none">
              01
            </div>
            <div className="relative z-10">
              <h2 className="font-display font-black text-3xl mb-4 text-[var(--forge-white)] tracking-wide">PRACTICE ARENA</h2>
              <p className="text-[var(--forge-steel)] text-lg max-w-sm mb-6">
                Solve algorithm problems. Filter by tag and difficulty. Master the algorithms that forge great engineers.
              </p>
              <Link to="/problems">
                <span className="text-[var(--forge-ember)] font-mono font-bold hover:underline">ACCESS ARCHIVES →</span>
              </Link>
            </div>
          </ForgeCard>

          {/* Card 2 */}
          <ForgeCard className="feature-card lg:col-span-6 min-h-[220px] p-8 relative overflow-hidden border-t-2 border-t-[var(--forge-gold)] hover:bg-[linear-gradient(to_bottom,rgba(255,184,0,0.05),transparent)]">
            <div className="absolute -top-12 -right-4 font-display text-[15vw] lg:text-[12vw] leading-none text-[var(--forge-white)] opacity-[0.03] select-none pointer-events-none">
              02
            </div>
            <div className="relative z-10">
              <h2 className="font-display font-black text-2xl mb-2 text-[var(--forge-white)] tracking-wide">LIVE DUELS</h2>
              <p className="text-[var(--forge-steel)] text-base mb-4">
                Real-time 1v1 battles. Timer. ELO rating. Glory.
              </p>
              <Link to="/duel">
                <span className="text-[var(--forge-gold)] font-mono font-bold hover:underline">FIND A DUEL →</span>
              </Link>
            </div>
          </ForgeCard>

          {/* Card 3 */}
          <ForgeCard className="feature-card lg:col-span-6 min-h-[220px] p-8 relative overflow-hidden border-t-2 border-t-[var(--forge-steel)] hover:bg-[linear-gradient(to_bottom,rgba(143,170,191,0.05),transparent)]">
            <div className="absolute -top-12 -right-4 font-display text-[15vw] lg:text-[12vw] leading-none text-[var(--forge-white)] opacity-[0.03] select-none pointer-events-none">
              03
            </div>
            <div className="relative z-10">
              <h2 className="font-display font-black text-2xl mb-2 text-[var(--forge-white)] tracking-wide">CODE FORGE</h2>
              <p className="text-[var(--forge-steel)] text-base mb-4">
                Multi-language editor. C++, Python, JavaScript. Fast execution.
              </p>
              <Link to="/problems">
                <span className="text-[var(--forge-steel)] font-mono font-bold hover:underline">TRY EDITOR →</span>
              </Link>
            </div>
          </ForgeCard>
        </div>
      </section>

      {/* 4. LEADERBOARD PREVIEW */}
      {leaders.length > 0 && (
      <section className="lb-section py-24 bg-[var(--forge-surface)] relative z-10 border-y border-[var(--forge-border)]">
        <div className="max-w-4xl mx-auto px-6">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
            <h2 className="font-display font-black text-3xl text-[var(--forge-white)] tracking-wide">TOP COMBATANTS</h2>
            <Link to="/leaderboard" className="text-[var(--forge-ember)] font-mono text-sm hover:underline drop-shadow-[0_0_8px_var(--forge-glow)]">
              [ SEE FULL LEADERBOARD → ]
            </Link>
          </div>
          
          <div className="flex flex-col gap-3">
            {leaders.map((u, i) => (
              <ForgeCard key={u.userId} className={`lb-row flex items-center px-6 py-4 ${i === 0 ? 'border-[var(--forge-gold)] bg-[linear-gradient(90deg,rgba(255,184,0,0.05),transparent)]' : ''}`}>
                <div className="w-12 text-[var(--forge-dim)] font-mono font-bold text-lg text-center">
                  #{u.rank}
                </div>
                <div className="w-10 text-xl text-center">
                  {BADGES[i]}
                </div>
                <div className={`flex-1 font-bold tracking-widest ${i === 0 ? 'text-[var(--forge-gold)]' : 'text-[var(--forge-white)]'}`}>
                  {u.username}
                </div>
                <div className="font-mono text-[var(--forge-steel)] font-bold">
                  {u.score.toLocaleString()} <span className="text-[var(--forge-dim)] text-xs">PTS</span>
                </div>
              </ForgeCard>
            ))}
          </div>
        </div>
      </section>
      )}

      {/* 5. FINAL CTA BANNER */}
      <section className="relative z-10 w-full bg-[#11161B] border-t border-[var(--forge-border)] py-32 overflow-hidden">
        {/* Ember gradient bleed from corner */}
        <div className="absolute bottom-0 right-0 w-[60vw] h-[60vw] max-w-[800px] max-h-[800px] bg-[radial-gradient(ellipse_at_bottom_right,var(--forge-glow),transparent_60%)] pointer-events-none mix-blend-screen" />
        
        <div className="max-w-5xl mx-auto px-6 text-center shadow-none relative z-10">
          <h2 className="font-display font-black text-4xl md:text-6xl text-[var(--forge-white)] tracking-tight mb-12 uppercase drop-shadow-[0_0_12px_rgba(255,107,53,0.3)]">
            Your next problem is waiting.
          </h2>
          <Link to="/problems">
            <ForgeButton variant="primary" className="text-xl py-5 px-12 shadow-[0_0_30px_var(--forge-glow)]">
              [ START NOW → ]
            </ForgeButton>
          </Link>
        </div>
      </section>
    </div>
  );
}
