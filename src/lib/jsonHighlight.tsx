import React from 'react';

/**
 * Safe React syntax highlighter for Stripe PaymentIntent, SPT, and Dispute JSON.
 * Renders pure React text spans (zero dangerouslySetInnerHTML).
 */
export const JsonBlock: React.FC<{ data: unknown; maxHeightClass?: string }> = ({
  data,
  maxHeightClass = 'max-h-80',
}) => {
  const formatted = JSON.stringify(data, null, 2);
  const lines = formatted.split('\n');

  return (
    <pre
      className={`p-4 rounded-xl bg-[#0A2540] text-[#E2E8F0] text-[12px] font-mono-tabular overflow-x-auto overflow-y-auto leading-relaxed ${maxHeightClass}`}
    >
      {lines.map((line, i) => {
        const keyMatch = line.match(/^(\s*)("[^"]+")(:\s*)(.*)$/);
        if (keyMatch) {
          const [, indent, key, colon, rest] = keyMatch;
          let valColor = 'text-[#E2E8F0]';
          if (rest.startsWith('"')) valColor = 'text-[#86EFAC]';
          else if (/^-?\d/.test(rest)) valColor = 'text-[#93C5FD]';
          else if (/^(true|false|null)/.test(rest)) valColor = 'text-[#FDE68A]';

          return (
            <div key={i} className="whitespace-pre">
              <span>{indent}</span>
              <span className="text-[#A5B4FC]">{key}</span>
              <span className="text-[#94A3B8]">{colon}</span>
              <span className={valColor}>{rest}</span>
            </div>
          );
        }
        return (
          <div key={i} className="whitespace-pre text-[#94A3B8]">
            {line}
          </div>
        );
      })}
    </pre>
  );
};
