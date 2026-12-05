import React from 'react';

/**
 * Safe React syntax highlighter for Stripe PaymentIntent, SPT, and Dispute JSON.
 * Signet /v2 Obsidian Dark Theme developer console.
 */
export const JsonBlock: React.FC<{ data: unknown; maxHeightClass?: string }> = ({
  data,
  maxHeightClass = 'max-h-80',
}) => {
  const formatted = JSON.stringify(data, null, 2);
  const lines = formatted.split('\n');

  return (
    <pre
      className={`p-4 rounded-xl bg-[#070B14] border border-white/[0.1] text-[#E2E8F0] text-[12px] font-mono-tabular overflow-x-auto overflow-y-auto leading-relaxed shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] ${maxHeightClass}`}
    >
      {lines.map((line, i) => {
        const keyMatch = line.match(/^(\s*)("[^"]+")(:\s*)(.*)$/);
        if (keyMatch) {
          const [, indent, key, colon, rest] = keyMatch;
          let valColor = 'text-[#E2E8F0]';
          if (rest.startsWith('"')) valColor = 'text-[#4ADE80]';
          else if (/^-?\d/.test(rest)) valColor = 'text-[#38BDF8]';
          else if (/^(true|false|null)/.test(rest)) valColor = 'text-[#FBBF24]';

          return (
            <div key={i} className="whitespace-pre">
              <span>{indent}</span>
              <span className="text-[#A5B4FC] font-medium">{key}</span>
              <span className="text-[#64748B]">{colon}</span>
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
