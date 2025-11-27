import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { Send, Loader2, Dog, Cat, Circle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Species } from '@/types';

interface ChatInputProps {
  onSend: (message: string, species?: Species) => void;
  isLoading: boolean;
  disabled?: boolean;
}

const speciesOptions: { value: Species; label: string; icon: typeof Dog }[] = [
  { value: 'canine', label: 'Canino', icon: Dog },
  { value: 'feline', label: 'Felino', icon: Cat },
  { value: 'equine', label: 'Equino', icon: Circle },
];

export function ChatInput({ onSend, isLoading, disabled = false }: ChatInputProps) {
  const [message, setMessage] = useState('');
  const [selectedSpecies, setSelectedSpecies] = useState<Species | undefined>();

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (message.trim() && !isLoading && !disabled) {
      onSend(message.trim(), selectedSpecies);
      setMessage('');
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {/* Species selector */}
      <div className="flex items-center gap-2">
        <span className="text-xs text-slate-500">Espécie (opcional):</span>
        <div className="flex gap-1">
          {speciesOptions.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              onClick={() =>
                setSelectedSpecies(selectedSpecies === value ? undefined : value)
              }
              className={cn(
                'flex items-center gap-1 px-2 py-1 rounded-md text-xs transition-colors',
                selectedSpecies === value
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-slate-300'
              )}
            >
              <Icon className="w-3 h-3" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Input area */}
      <div className="flex gap-2">
        <div className="flex-1 relative">
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Pergunte sobre um medicamento veterinário..."
            disabled={isLoading || disabled}
            rows={1}
            className="w-full resize-none rounded-xl bg-slate-800/60 border border-slate-700/50 px-4 py-3 text-sm text-slate-200 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed"
            style={{ minHeight: '48px', maxHeight: '120px' }}
          />
        </div>

        <Button
          type="submit"
          size="icon"
          disabled={!message.trim() || isLoading || disabled}
          className="h-12 w-12 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-emerald-600/20"
        >
          {isLoading ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <Send className="w-5 h-5" />
          )}
        </Button>
      </div>
    </form>
  );
}
