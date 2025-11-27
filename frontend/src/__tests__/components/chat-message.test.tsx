import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ChatMessage } from '@/components/chat/chat-message';
import type { ChatMessage as ChatMessageType, FollowUpQuestion } from '@/types';

describe('ChatMessage', () => {
  const baseUserMessage: ChatMessageType = {
    id: 'msg-1',
    role: 'user',
    content: 'Me fale sobre Amoxicilina para cães',
    timestamp: new Date('2024-01-15T10:30:00'),
  };

  const baseAssistantMessage: ChatMessageType = {
    id: 'msg-2',
    role: 'assistant',
    content: 'A Amoxicilina é um antibiótico amplamente utilizado em medicina veterinária.',
    timestamp: new Date('2024-01-15T10:30:05'),
  };

  it('renders user message correctly', () => {
    render(<ChatMessage message={baseUserMessage} />);

    expect(screen.getByText('Me fale sobre Amoxicilina para cães')).toBeInTheDocument();
    expect(screen.getByText('10:30')).toBeInTheDocument();
  });

  it('renders assistant message correctly', () => {
    render(<ChatMessage message={baseAssistantMessage} />);

    expect(
      screen.getByText('A Amoxicilina é um antibiótico amplamente utilizado em medicina veterinária.')
    ).toBeInTheDocument();
  });

  it('renders error message with special styling', () => {
    const errorMessage: ChatMessageType = {
      ...baseAssistantMessage,
      content: 'Erro ao processar sua solicitação.',
      isError: true,
    };

    render(<ChatMessage message={errorMessage} />);

    expect(screen.getByText('Erro ao processar sua solicitação.')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('renders scientific articles when present', () => {
    const messageWithArticles: ChatMessageType = {
      ...baseAssistantMessage,
      articles: [
        {
          id: '12345',
          title: 'Amoxicillin in Canine Medicine',
          authors: ['Smith J', 'Jones M'],
          summary: 'A study on the efficacy of amoxicillin.',
          publicationDate: '2023-06',
          link: 'https://pubmed.ncbi.nlm.nih.gov/12345',
        },
      ],
    };

    render(<ChatMessage message={messageWithArticles} />);

    expect(screen.getByText('Artigos Científicos (1)')).toBeInTheDocument();
    expect(screen.getByText('Amoxicillin in Canine Medicine')).toBeInTheDocument();
    expect(screen.getByText('A study on the efficacy of amoxicillin.')).toBeInTheDocument();
  });

  it('renders availability CTA when follow-up is present', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();

    const followUp: FollowUpQuestion = {
      question: 'Deseja consultar a disponibilidade de Amoxicilina?',
      productName: 'Amoxicilina',
      messageId: 'msg-2',
    };

    const messageWithFollowUp: ChatMessageType = {
      ...baseAssistantMessage,
      followUp,
    };

    render(
      <ChatMessage
        message={messageWithFollowUp}
        onAvailabilityConfirm={onConfirm}
        isCheckingAvailability={false}
      />
    );

    expect(screen.getByText('Deseja consultar a disponibilidade de Amoxicilina?')).toBeInTheDocument();

    const button = screen.getByRole('button', { name: /consultar disponibilidade/i });
    await user.click(button);

    expect(onConfirm).toHaveBeenCalledWith(followUp);
  });

  it('renders availability card when availability info is present', () => {
    const messageWithAvailability: ChatMessageType = {
      ...baseAssistantMessage,
      content: 'Aqui estão as informações de disponibilidade:',
      availability: {
        found: true,
        available: true,
        product: {
          productId: 'prod-1',
          name: 'Amoxicilina 500mg',
          price: 45.9,
          stock: 150,
          lastUpdated: '2024-01-15T10:00:00Z',
        },
        message: 'Produto disponível em estoque.',
      },
      alert: 'Uso somente com prescrição veterinária.',
    };

    render(<ChatMessage message={messageWithAvailability} />);

    expect(screen.getByText('Informações de Estoque')).toBeInTheDocument();
    expect(screen.getByText('Produto disponível em estoque.')).toBeInTheDocument();
    expect(screen.getByText('R$ 45,90')).toBeInTheDocument();
    expect(screen.getByText('150 unidades')).toBeInTheDocument();
    expect(screen.getByText('Uso somente com prescrição veterinária.')).toBeInTheDocument();
  });

  it('shows loading state on availability button', () => {
    const followUp: FollowUpQuestion = {
      question: 'Deseja consultar?',
      productName: 'Amoxicilina',
      messageId: 'msg-2',
    };

    const messageWithFollowUp: ChatMessageType = {
      ...baseAssistantMessage,
      followUp,
    };

    render(
      <ChatMessage
        message={messageWithFollowUp}
        onAvailabilityConfirm={vi.fn()}
        isCheckingAvailability={true}
      />
    );

    expect(screen.getByText('Consultando...')).toBeInTheDocument();
    expect(screen.getByRole('button')).toBeDisabled();
  });
});
