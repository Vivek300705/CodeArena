// Problem descriptions use a little Markdown: headings, lists, `code`, **bold** and powers like 10^4.
const inline = (text) =>
  text.split(/(`[^`]+`|\*\*[^*]+\*\*|\^\d+)/).map((part, i) => {
    if (i % 2 === 0) return part;
    if (part[0] === '`') return <code key={i} className="px-1.5 py-0.5 bg-[#0A0D11] border border-[var(--forge-border)] font-mono text-sm text-[var(--forge-white)]">{part.slice(1, -1)}</code>;
    if (part[0] === '*') return <strong key={i} className="text-[var(--forge-white)]">{part.slice(2, -2)}</strong>;
    return <sup key={i}>{part.slice(1)}</sup>;
  });

const LINE = /^(?:(#{1,6}) |([-*]) |(\d+)\. )?(.*)$/;

export default function ProblemText({ text }) {
  const blocks = [];
  for (const line of (text || '').split('\n')) {
    const [, heading, bullet, number, content] = line.trim().match(LINE);
    const type = heading ? 'h3' : bullet ? 'ul' : number ? 'ol' : content ? 'p' : 'gap';
    const last = blocks.at(-1);
    // Neighbouring lines belong together, except headings: each is its own.
    if (last?.type === type && type !== 'h3') last.lines.push(content);
    else blocks.push({ type, lines: [content] });
  }

  return blocks.map(({ type, lines }, i) => {
    if (type === 'gap') return null;
    if (type === 'h3') return <h3 key={i} className="mt-6 mb-3 text-[var(--forge-white)] font-bold">{inline(lines[0])}</h3>;
    if (type === 'p') return <p key={i} className="mb-4">{inline(lines.join(' '))}</p>;
    const List = type;
    return (
      <List key={i} className={`mb-4 pl-6 space-y-1 ${type === 'ul' ? 'list-disc' : 'list-decimal'}`}>
        {lines.map((line, j) => <li key={j}>{inline(line)}</li>)}
      </List>
    );
  });
}
