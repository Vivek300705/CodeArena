import React, { useState } from 'react';
import { useSEO } from '../hooks/useSEO.js';
import { CONTACT_EMAIL } from '../config/contact.js';
import { ChevronDown } from 'lucide-react';

const faqs = [
  {
    q: "What is CodeArena?",
    a: "A platform for real-time 1v1 coding battles where two developers race through the same three problems. You score points for each one you solve, with a bonus for solving it first, and the highest score wins."
  },
  {
    q: "How do I start a battle?",
    a: "Create a match on the Duel page and send its code to your opponent. The battle starts for both of you as soon as they enter it."
  },
  {
    q: "What programming languages are supported?",
    a: "Python, JavaScript and C++. You can switch languages freely during practice or battles."
  },
  {
    q: "How is ELO calculated?",
    a: "Your ELO goes up when you beat higher-ranked opponents and drops less when you lose to stronger ones. It accurately reflects your true coding ability over time."
  },
  {
    q: "Is there a practice mode?",
    a: "Yes. You can solve problems solo without any time pressure to sharpen your skills before entering battles."
  },
  {
    q: "What are the fair play rules?",
    a: "Solve the problems yourself: no pre-written code, bots or AI tools during battles. There is no automatic detection, so if you think someone cheated, please report it by email."
  },
  {
    q: "Can I battle my friends?",
    a: "Yes! Create a match on the Duel page, send your friend the match code, and start battling."
  },
  {
    q: "Is CodeArena free to use?",
    a: "Yes, CodeArena is free to use. Sign up and start battling immediately."
  },
  {
    q: "How do I report a bug or cheater?",
    a: `Email ${CONTACT_EMAIL} with the details and we will look into it.`
  },
  {
    q: "Can I delete my account?",
    a: `Yes. Email ${CONTACT_EMAIL} from the address you signed up with and ask us to delete your account. Your data will be removed within 30 days.`
  },
  {
    q: "What happens if my internet disconnects during a battle?",
    a: "The battle keeps running, so reconnect as soon as you can. Your score is kept. A battle ends when a player solves all three problems, when a player leaves, or after 60 minutes."
  },
  {
    q: "How do I climb the leaderboard?",
    a: "Solve problems. Each problem earns points the first time you solve it. Battles change your ELO rating, which is separate from the leaderboard."
  }
];

function FAQAccordion({ item, isOpen, onClick }) {
  return (
    <div className="border border-[var(--forge-border)] rounded-lg overflow-hidden mb-4 bg-[var(--forge-surface)]">
      <button 
        className="w-full text-left px-6 py-5 flex items-center justify-between font-bold text-lg text-[var(--forge-white)] hover:bg-[var(--forge-panel)] transition-colors"
        onClick={onClick}
      >
        <span>{item.q}</span>
        <ChevronDown 
          className={`text-[var(--forge-ember)] transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`} 
          size={20} 
        />
      </button>
      <div 
        className={`px-6 overflow-hidden transition-all duration-300 ease-in-out ${isOpen ? 'max-h-96 pb-5 opacity-100' : 'max-h-0 opacity-0'}`}
      >
        <p className="text-[var(--forge-steel)]">{item.a}</p>
      </div>
    </div>
  );
}

export default function FAQ() {
  useSEO({
    title: 'FAQ | CodeArena',
    description: "Got questions about CodeArena? Find answers about battles, ELO rating, supported languages, fair play, and more.",
    exact: true
  });

  const [openIndex, setOpenIndex] = useState(null);

  return (
    <div className="min-h-screen bg-[var(--forge-bg)] text-[var(--forge-white)] font-ui pt-24 pb-20">
      <div className="max-w-3xl mx-auto px-6">
        
        <div className="text-center mb-16">
          <h1 className="text-4xl md:text-5xl font-black font-display text-transparent bg-clip-text bg-gradient-to-r from-[var(--forge-white)] to-[var(--forge-steel)] mb-4">
            Frequently Asked Questions
          </h1>
          <p className="text-[var(--forge-steel)] text-xl">Everything you need to know about the Arena.</p>
        </div>

        <div>
          {faqs.map((faq, idx) => (
            <FAQAccordion 
              key={idx} 
              item={faq} 
              isOpen={openIndex === idx} 
              onClick={() => setOpenIndex(openIndex === idx ? null : idx)} 
            />
          ))}
        </div>

      </div>
    </div>
  );
}
