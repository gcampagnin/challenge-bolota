import { useState, useRef, useEffect, useCallback } from 'react';
import { LogOut, Stethoscope, Bot, Loader2, Search, BookOpen, Database } from 'lucide-react';
import { useAuth } from '@/contexts/auth-context';
import { conversationApi, ApiError } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { ChatMessage } from './chat-message';
import { ChatInput } from './chat-input';
import type { ChatMessage as ChatMessageType, Species, FollowUpQuestion } from '@/types';

export function ChatPage() {
  const { user, logout } = useAuth();
  const [messages, setMessages] = useState<ChatMessageType[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isCheckingAvailability, setIsCheckingAvailability] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  const handleSendMessage = async (content: string, species?: Species) => {
    const userMessage: ChatMessageType = {
      id: crypto.randomUUID(),
      role: 'user',
      content,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setIsLoading(true);

    try {
      const response = await conversationApi.sendMessage({
        message: content,
        species,
      });

      const assistantMessage: ChatMessageType = {
        id: response.messageId,
        role: 'assistant',
        content: response.content,
        timestamp: new Date(response.timestamp),
        articles: response.articles,
        followUp: response.followUp,
        alert: response.alert,
        isError: response.type === 'error',
      };

      setMessages((prev) => [...prev, assistantMessage]);
    } catch (error) {
      const errorMessage =
        error instanceof ApiError
          ? getErrorMessage(error)
          : 'Erro inesperado. Por favor, tente novamente.';

      const errorResponse: ChatMessageType = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: errorMessage,
        timestamp: new Date(),
        isError: true,
      };

      setMessages((prev) => [...prev, errorResponse]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleAvailabilityConfirm = async (followUp: FollowUpQuestion) => {
    setIsCheckingAvailability(true);

    try {
      const response = await conversationApi.checkAvailability(
        followUp.messageId,
        {
          productName: followUp.productName,
          confirmation: 'sim',
        }
      );

      const availabilityMessage: ChatMessageType = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: `Aqui estão as informações de disponibilidade para ${followUp.productName}:`,
        timestamp: new Date(response.timestamp),
        availability: response.availability,
        alert: response.alert,
      };

      setMessages((prev) => [...prev, availabilityMessage]);
    } catch (error) {
      const errorMessage =
        error instanceof ApiError
          ? getErrorMessage(error)
          : 'Erro ao consultar disponibilidade. Tente novamente.';

      const errorResponse: ChatMessageType = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: errorMessage,
        timestamp: new Date(),
        isError: true,
      };

      setMessages((prev) => [...prev, errorResponse]);
    } finally {
      setIsCheckingAvailability(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 flex flex-col">
      <header className="border-b border-slate-800/50 bg-slate-900/50 backdrop-blur-xl sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-gradient-to-br from-emerald-500 to-cyan-500 rounded-xl flex items-center justify-center shadow-lg shadow-emerald-500/20">
              <Stethoscope className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold bg-gradient-to-r from-emerald-400 to-cyan-400 bg-clip-text text-transparent">
                Bolota
              </h1>
              <p className="text-xs text-slate-500">Assistente Veterinário</p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right hidden sm:block">
              <p className="text-sm font-medium text-slate-300">{user?.name}</p>
              <p className="text-xs text-slate-500 capitalize">
                {user?.role === 'veterinary' ? 'Veterinário' : 'Equipe Interna'}
              </p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={logout}
              className="text-slate-400 hover:text-slate-200 hover:bg-slate-800"
            >
              <LogOut className="w-5 h-5" />
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 overflow-hidden flex flex-col">
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
            {messages.length === 0 ? (
              <EmptyState />
            ) : (
              messages.map((message, index) => (
                <ChatMessage
                  key={message.id}
                  message={message}
                  onAvailabilityConfirm={
                    index === messages.length - 1 ? handleAvailabilityConfirm : undefined
                  }
                  isCheckingAvailability={isCheckingAvailability}
                />
              ))
            )}

            {isLoading && <LoadingIndicator />}

            {isCheckingAvailability && <AvailabilityLoadingIndicator />}

            <div ref={messagesEndRef} />
          </div>
        </div>

        <div className="border-t border-slate-800/50 bg-slate-900/50 backdrop-blur-xl">
          <div className="max-w-4xl mx-auto px-4 py-4">
            <ChatInput
              onSend={handleSendMessage}
              isLoading={isLoading}
              disabled={isCheckingAvailability}
            />
          </div>
        </div>
      </main>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="h-full flex flex-col items-center justify-center py-16 text-center">
      <div className="w-20 h-20 bg-gradient-to-br from-emerald-500/20 to-cyan-500/20 rounded-2xl flex items-center justify-center mb-6 border border-emerald-600/20">
        <Bot className="w-10 h-10 text-emerald-400" />
      </div>
      <h2 className="text-xl font-semibold text-slate-200 mb-2">
        Olá! Sou o Bolota 🌰
      </h2>
      <p className="text-slate-400 max-w-md mb-6">
        Seu assistente especializado em medicamentos veterinários. Posso ajudar com
        informações científicas e disponibilidade de produtos.
      </p>
      <div className="grid gap-2 text-sm text-slate-500">
        <p>Experimente perguntar:</p>
        <div className="flex flex-wrap justify-center gap-2">
          {[
            'Me fale sobre Amoxicilina para cães',
            'Indicações de Meloxicam para gatos',
            'Ivermectina em equinos',
          ].map((suggestion) => (
            <span
              key={suggestion}
              className="px-3 py-1.5 bg-slate-800/50 rounded-full text-slate-400 border border-slate-700/50"
            >
              {suggestion}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function getErrorMessage(error: ApiError): string {
  switch (error.status) {
    case 401:
      return 'Sessão expirada. Por favor, faça login novamente.';
    case 502:
    case 504:
      return 'O serviço PubMed está temporariamente indisponível. Tente novamente em alguns instantes.';
    case 503:
      return 'Serviço temporariamente indisponível. Tente novamente.';
    default:
      return 'Ocorreu um erro ao processar sua solicitação. Tente novamente.';
  }
}

function LoadingIndicator() {
  const [step, setStep] = useState(0);
  const steps = [
    { icon: Search, text: 'Analisando sua pergunta...' },
    { icon: BookOpen, text: 'Buscando artigos científicos no PubMed...' },
    { icon: Bot, text: 'Gerando resposta com IA...' },
  ];

  useEffect(() => {
    const interval = setInterval(() => {
      setStep((prev) => (prev + 1) % steps.length);
    }, 2500);
    return () => clearInterval(interval);
  }, []);

  const CurrentIcon = steps[step].icon;

  return (
    <div className="flex gap-4 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="flex-shrink-0">
        <div className="w-10 h-10 bg-gradient-to-br from-emerald-500 to-cyan-500 rounded-xl flex items-center justify-center shadow-lg shadow-emerald-500/20">
          <Bot className="w-5 h-5 text-white" />
        </div>
      </div>

      <div className="flex-1 max-w-3xl">
        <div className="bg-slate-800/50 backdrop-blur-sm rounded-2xl rounded-tl-sm p-4 border border-slate-700/50">
          <div className="flex items-center gap-3">
            <div className="relative">
              <div className="w-10 h-10 rounded-full border-2 border-emerald-500/20 flex items-center justify-center">
                <Loader2 className="w-5 h-5 text-emerald-400 animate-spin" />
              </div>
              <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-emerald-500 animate-spin" />
            </div>

            <div className="flex-1">
              <div className="flex items-center gap-2 text-emerald-400 font-medium">
                <CurrentIcon className="w-4 h-4" />
                <span className="text-sm">{steps[step].text}</span>
              </div>

              <div className="flex gap-1.5 mt-2">
                {steps.map((_, index) => (
                  <div
                    key={index}
                    className={`h-1.5 rounded-full transition-all duration-300 ${
                      index === step
                        ? 'w-6 bg-emerald-500'
                        : index < step
                        ? 'w-1.5 bg-emerald-500/50'
                        : 'w-1.5 bg-slate-600'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="flex gap-1 mt-3 ml-1">
            <span className="w-2 h-2 bg-emerald-400 rounded-full animate-bounce [animation-delay:-0.3s]" />
            <span className="w-2 h-2 bg-emerald-400 rounded-full animate-bounce [animation-delay:-0.15s]" />
            <span className="w-2 h-2 bg-emerald-400 rounded-full animate-bounce" />
          </div>
        </div>
      </div>
    </div>
  );
}

function AvailabilityLoadingIndicator() {
  return (
    <div className="flex gap-4 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="flex-shrink-0">
        <div className="w-10 h-10 bg-gradient-to-br from-emerald-500 to-cyan-500 rounded-xl flex items-center justify-center shadow-lg shadow-emerald-500/20">
          <Bot className="w-5 h-5 text-white" />
        </div>
      </div>

      <div className="flex-1 max-w-3xl">
        <div className="bg-slate-800/50 backdrop-blur-sm rounded-2xl rounded-tl-sm p-4 border border-slate-700/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full border-2 border-amber-500/20 flex items-center justify-center">
              <Database className="w-5 h-5 text-amber-400 animate-pulse" />
            </div>

            <div className="flex-1">
              <div className="flex items-center gap-2 text-amber-400 font-medium">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span className="text-sm">Consultando disponibilidade em estoque...</span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Verificando preço e quantidade disponível
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
