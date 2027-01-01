import React from 'react';
import { useSEO } from '../hooks/useSEO.js';
import { CONTACT_EMAIL } from '../config/contact.js';
import { Mail } from 'lucide-react';

export default function PrivacyPolicy() {
  useSEO({
    title: 'Privacy Policy',
    description: "Read CodeArena's Privacy Policy to understand how we collect, use, and protect your personal data.",
    exact: false
  });

  return (
    <div className="min-h-screen bg-[var(--forge-bg)] text-[var(--forge-white)] font-ui pt-24 pb-20">
      <div className="max-w-4xl mx-auto px-6">
        <div className="mb-12 border-b border-[var(--forge-border)] pb-8">
          <h1 className="text-4xl md:text-5xl font-black font-display text-transparent bg-clip-text bg-gradient-to-r from-[var(--forge-white)] to-[var(--forge-steel)] mb-4">
            Privacy Policy
          </h1>
          <p className="text-[var(--forge-steel)] text-lg">Last updated: April 2026</p>
        </div>

        <div className="space-y-12 text-[var(--forge-steel)]">
          <section>
            <h2 className="text-2xl font-bold font-display text-[var(--forge-white)] mb-4">1. What Data We Collect</h2>
            <ul className="list-disc pl-5 space-y-2">
              <li><strong>Account Information:</strong> Name, email, username, encrypted password, and profile data.</li>
              <li><strong>Platform Usage:</strong> Code submissions, battle history, ELO ranking.</li>
              <li><strong>Technical Data:</strong> IP address, browser/device information.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-2xl font-bold font-display text-[var(--forge-white)] mb-4">2. How We Use Data</h2>
            <p className="mb-4">We use your data to provide, improve, and secure the CodeArena platform:</p>
            <ul className="list-disc pl-5 space-y-2">
              <li>Running coding battles and calculating ELO.</li>
              <li>Answering you in the AI assistant. Your messages, and the problem and code you have open, are sent to Google Gemini when you use it.</li>
              <li>Fixing problems and improving the platform.</li>
              <li>Enforcing fair play and anti-cheat policies.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-2xl font-bold font-display text-[var(--forge-white)] mb-4">3. Cookies and Browser Storage</h2>
            <p>
              CodeArena does not use advertising or analytics cookies. Your browser stores your login so you stay signed in, 
              and logging out removes it. If you sign in with Google or GitHub, those services may set their own cookies.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-bold font-display text-[var(--forge-white)] mb-4">4. Data Sharing</h2>
            <p className="mb-4">
              <strong>We do NOT sell your data.</strong> We only share minimal data with service providers (hosting, database, sign-in, email, and the AI assistant) 
              and legal authorities if required by law.
            </p>
            <p>
              Your public profile, username, rank, and statistics are visible to other users on the platform.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-bold font-display text-[var(--forge-white)] mb-4">5. User Rights</h2>
            <p className="mb-4">You have the right to access, correct, delete, or port your data. To do so, email us at the address below.</p>
          </section>

          <section>
            <h2 className="text-2xl font-bold font-display text-[var(--forge-white)] mb-4">6. Data Retention</h2>
            <p className="mb-4">Personal data is securely deleted within 30 days of account deletion.</p>
          </section>

          <section>
            <h2 className="text-2xl font-bold font-display text-[var(--forge-white)] mb-4">7. Security</h2>
            <p className="mb-4">
              We protect your data using HTTPS encryption, hashed passwords, and access controls. 
              Always use a strong, unique password for your account.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-bold font-display text-[var(--forge-white)] mb-4">8. Children's Privacy</h2>
            <p className="mb-4">CodeArena is not intended for or directed at users under the age of 13.</p>
          </section>

          <section>
            <h2 className="text-2xl font-bold font-display text-[var(--forge-white)] mb-4">9. Policy Changes</h2>
            <p className="mb-4">Users will be notified of significant changes via email or platform notice.</p>
          </section>

          <section>
            <h2 className="text-2xl font-bold font-display text-[var(--forge-white)] mb-4">10. Contact Us</h2>
            <p className="flex items-center gap-2">
              <Mail size={18} className="text-[var(--forge-ember)]" /> 
              For privacy-related inquiries, contact:{' '}
              <a href={`mailto:${CONTACT_EMAIL}`} className="text-[var(--forge-white)] hover:text-[var(--forge-ember)] transition-colors">
                {CONTACT_EMAIL}
              </a>
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
