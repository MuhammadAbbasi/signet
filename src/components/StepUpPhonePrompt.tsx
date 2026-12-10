import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Fingerprint, Loader2, ShieldAlert, Smartphone, X } from 'lucide-react';
import type { TransactionTrace } from '@shared/types';
import { formatEur } from '../lib/format';

interface StepUpPhonePromptProps {
  trace: TransactionTrace | null;
  isResolving: boolean;
  onDecision: (decision: 'approve' | 'reject') => Promise<void>;
}

export const StepUpPhonePrompt: React.FC<StepUpPhonePromptProps> = ({
  trace,
  isResolving,
  onDecision,
}) => {
  const [dismissedTxId, setDismissedTxId] = useState<string | null>(null);
  const [verifyingPasskey, setVerifyingPasskey] = useState<boolean>(false);

  const visible = Boolean(
    trace && trace.outcome === 'held_step_up' && dismissedTxId !== trace.id
  );

  const handlePasskeyApprove = async () => {
    setVerifyingPasskey(true);
    await new Promise((r) => setTimeout(r, 380));
    setVerifyingPasskey(false);
    await onDecision('approve');
  };

  return (
    <AnimatePresence>
      {visible && trace && (
        <motion.div
          key={trace.id}
          initial={{ opacity: 0, y: 28, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.96 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="fixed bottom-5 right-5 z-40 w-[340px] max-w-[calc(100vw-2rem)] rounded-2xl bg-white/95 backdrop-blur-xl border border-[#F59E0B]/60 shadow-[0_22px_50px_-14px_rgba(10,37,64,0.28)] overflow-hidden"
          role="dialog"
          aria-label="Signet Passkey Approval Notification"
        >
          {/* Simulated Phone Push Notification Top Bar */}
          <div className="px-4 py-2.5 bg-[#FFFBEB] border-b border-[#FDE68A] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[11px] font-bold text-[#92400E]">
              <span className="w-5 h-5 rounded-md bg-gradient-to-br from-[#09192B] to-[#0D9488] text-white flex items-center justify-center">
                <Smartphone className="w-3 h-3" />
              </span>
              <span>Signet Passkey Push</span>
              <span className="font-normal text-[#B45309]">· Just now</span>
            </div>
            <button
              type="button"
              onClick={() => setDismissedTxId(trace.id)}
              className="p-0.5 rounded text-[#B45309] hover:text-[#78350F] cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Body */}
          <div className="p-4 space-y-3.5">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#FEF3C7] text-[#D97706] flex items-center justify-center shrink-0 mt-0.5">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div className="space-y-1 min-w-0">
                <div className="font-display text-sm font-extrabold text-[#0A2540] leading-snug">
                  Approve {formatEur(trace.finalAttemptedCents)}?
                </div>
                <p className="text-xs text-[#425466] leading-relaxed">
                  Your AI agent wants to pay{' '}
                  <strong className="text-[#0A2540]">{trace.finalPayee}</strong> for{' '}
                  <span className="text-[#0A2540]">{trace.itemTitle}</span>.
                </p>
              </div>
            </div>

            <div className="px-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between text-[11px] font-mono-tabular text-[#64748B]">
              <span>Stripe Hold</span>
              <span className="font-semibold text-[#B45309]">requires_capture</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isResolving || verifyingPasskey}
                onClick={handlePasskeyApprove}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-60"
              >
                {verifyingPasskey || isResolving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {verifyingPasskey ? 'Verifying Passkey…' : 'Capturing…'}
                  </>
                ) : (
                  <>
                    <Fingerprint className="w-4 h-4" />
                    Passkey Approve
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={isResolving || verifyingPasskey}
                onClick={() => onDecision('reject')}
                className="px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] hover:bg-[#FEF2F2] hover:border-[#FECACA] text-[#DC2626] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
              >
                Block
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
