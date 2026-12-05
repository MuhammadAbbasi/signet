import React from 'react';

/**
 * Safe React syntax highlighter for Stripe PaymentIntent, SPT, and Dispute JSON.
 * Signet v2: luminous high-contrast light developer console (zero heavy black blocks).
 */
export const JsonBlock: React.FC<{ data: unknown; maxHeightClass?: string }> = ({
  data,
  maxHeightClass = 'max-h-80',
}) => {
  const formatted = JSON.stringify(data, null, 2);
  const lines = formatted.split('\n');

  return (
    <pre
      className={`p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A] text-[12px] font-mono-tabular overflow-x-auto overflow-y-auto leading-relaxed shadow-[inset_0_1px_2px_rgba(15,23,42,0.03)] ${maxHeightClass}`}
    >
      {lines.map((line, i) => {
        const keyMatch = line.match(/^(\s*)("[^"]+")(:\s*)(.*)$/);
        if (keyMatch) {
          const [, indent, key, colon, rest] = keyMatch;
          let valColor = 'text-[#0F172A]';
          if (rest.startsWith('"')) valColor = 'text-[#15803D]';
          else if (/^-?\d/.test(rest)) valColor = 'text-[#0369A1]';
          else if (/^(true|false|null)/.test(rest)) valColor = 'text-[#B45309]';

          return (
            <div key={i} className="whitespace-pre">
              <span>{indent}</span>
              <span className="text-[#4F46E5] font-medium">{key}</span>
              <span className="text-[#94A3B8]">{colon}</span>
              <span className={valColor}>{rest}</span>
            </div>
          );
        }
        return (
          <div key={i} className="whitespace-pre text-[#64748B]">
            {line}
          </div>
        );
      })}
    </pre>
  );
};
