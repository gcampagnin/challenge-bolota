import { Bot, User, AlertCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { ArticlesPanel } from './articles-panel';
import { AvailabilityCard } from './availability-card';
import { AvailabilityCta } from './availability-cta';
import { cn } from '@/lib/utils';
import type { ChatMessage as ChatMessageType, FollowUpQuestion } from '@/types';

interface ChatMessageProps {
  message: ChatMessageType;
  onAvailabilityConfirm?: (followUp: FollowUpQuestion) => void;
  isCheckingAvailability?: boolean;
}

export function ChatMessage({
  message,
  onAvailabilityConfirm,
  isCheckingAvailability = false,
}: ChatMessageProps) {
  const isUser = message.role === 'user';

  return (
    <div
      className={cn(
        'flex gap-3 animate-in slide-in-from-bottom-2 duration-300',
        isUser ? 'flex-row-reverse' : 'flex-row'
      )}
    >
      {/* Avatar */}
      <div
        className={cn(
          'flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center',
          isUser
            ? 'bg-slate-700'
            : 'bg-gradient-to-br from-emerald-500 to-cyan-500'
        )}
      >
        {isUser ? (
          <User className="w-4 h-4 text-slate-300" />
        ) : (
          <Bot className="w-4 h-4 text-white" />
        )}
      </div>

      {/* Message content */}
      <div
        className={cn(
          'flex-1 max-w-[85%] space-y-2',
          isUser && 'flex flex-col items-end'
        )}
      >
        <div
          className={cn(
            'rounded-2xl px-4 py-3',
            isUser
              ? 'bg-emerald-600 text-white rounded-br-md'
              : 'bg-slate-800/60 text-slate-200 rounded-bl-md border border-slate-700/50',
            message.isError && !isUser && 'border-red-800/50 bg-red-950/30'
          )}
        >
          {message.isError && !isUser && (
            <Alert variant="destructive" className="mb-2 bg-transparent border-0 p-0">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{message.content}</AlertDescription>
            </Alert>
          )}

          {!message.isError && (
            <p className="text-sm whitespace-pre-wrap leading-relaxed">
              {message.content}
            </p>
          )}
        </div>

        {/* Scientific articles panel */}
        {message.articles && message.articles.length > 0 && (
          <ArticlesPanel articles={message.articles} />
        )}

        {/* Availability result */}
        {message.availability && (
          <AvailabilityCard
            availability={message.availability}
            alert={message.alert}
          />
        )}

        {/* Follow-up CTA for availability check */}
        {message.followUp && onAvailabilityConfirm && !message.availability && (
          <AvailabilityCta
            followUp={message.followUp}
            onConfirm={onAvailabilityConfirm}
            isLoading={isCheckingAvailability}
          />
        )}

        {/* Regulatory alert (outside availability) */}
        {message.alert && !message.availability && (
          <Alert variant="warning" className="mt-2 bg-yellow-950/30 border-yellow-600/30">
            <AlertDescription className="text-xs font-medium">
              {message.alert}
            </AlertDescription>
          </Alert>
        )}

        {/* Timestamp */}
        <span className="text-[10px] text-slate-500 px-2">
          {message.timestamp.toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </span>
      </div>
    </div>
  );
}
