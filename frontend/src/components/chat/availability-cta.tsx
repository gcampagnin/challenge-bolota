import { ShoppingCart, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { FollowUpQuestion } from '@/types';

interface AvailabilityCtaProps {
  followUp: FollowUpQuestion;
  onConfirm: (followUp: FollowUpQuestion) => void;
  isLoading: boolean;
}

export function AvailabilityCta({
  followUp,
  onConfirm,
  isLoading,
}: AvailabilityCtaProps) {
  return (
    <div className="mt-4 p-4 bg-gradient-to-r from-emerald-950/40 to-cyan-950/40 border border-emerald-700/30 rounded-lg">
      <p className="text-sm text-slate-300 mb-3">{followUp.question}</p>
      <Button
        onClick={() => onConfirm(followUp)}
        disabled={isLoading}
        className="bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 text-white shadow-lg shadow-emerald-600/20"
      >
        {isLoading ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Consultando...
          </>
        ) : (
          <>
            <ShoppingCart className="mr-2 h-4 w-4" />
            Consultar Disponibilidade
          </>
        )}
      </Button>
    </div>
  );
}
