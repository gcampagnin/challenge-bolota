import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ChatInput } from '@/components/chat/chat-input';

describe('ChatInput', () => {
  it('renders input and send button', () => {
    render(<ChatInput onSend={vi.fn()} isLoading={false} />);

    expect(
      screen.getByPlaceholderText('Pergunte sobre um medicamento veterinário...')
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '' })).toBeInTheDocument(); // Send button has no text
  });

  it('calls onSend with message when form is submitted', async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();

    render(<ChatInput onSend={onSend} isLoading={false} />);

    const input = screen.getByPlaceholderText('Pergunte sobre um medicamento veterinário...');
    const form = input.closest('form');
    const submitButton = form ? within(form).getByRole('button', { name: '' }) : null;

    await user.type(input, 'Me fale sobre Amoxicilina');

    if (submitButton) {
      await user.click(submitButton);
    }

    expect(onSend).toHaveBeenCalledWith('Me fale sobre Amoxicilina', undefined);
  });

  it('calls onSend with species when selected', async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();

    render(<ChatInput onSend={onSend} isLoading={false} />);

    // Select species
    await user.click(screen.getByText('Canino'));

    // Type message and submit with Enter
    const input = screen.getByPlaceholderText('Pergunte sobre um medicamento veterinário...');
    await user.type(input, 'Amoxicilina{Enter}');

    expect(onSend).toHaveBeenCalledWith('Amoxicilina', 'canine');
  });

  it('clears input after sending', async () => {
    const user = userEvent.setup();

    render(<ChatInput onSend={vi.fn()} isLoading={false} />);

    const input = screen.getByPlaceholderText('Pergunte sobre um medicamento veterinário...');
    await user.type(input, 'Test message{Enter}');

    expect(input).toHaveValue('');
  });

  it('disables input when loading', () => {
    render(<ChatInput onSend={vi.fn()} isLoading={true} />);

    expect(
      screen.getByPlaceholderText('Pergunte sobre um medicamento veterinário...')
    ).toBeDisabled();
  });

  it('disables submit button when input is empty', () => {
    render(<ChatInput onSend={vi.fn()} isLoading={false} />);

    const form = screen.getByPlaceholderText('Pergunte sobre um medicamento veterinário...').closest('form');
    const submitButton = form ? within(form).getByRole('button', { name: '' }) : null;

    expect(submitButton).toBeDisabled();
  });

  it('does not send empty messages', async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();

    render(<ChatInput onSend={onSend} isLoading={false} />);

    const input = screen.getByPlaceholderText('Pergunte sobre um medicamento veterinário...');
    await user.type(input, '   {Enter}'); // Only whitespace

    expect(onSend).not.toHaveBeenCalled();
  });

  it('toggles species selection off when clicked again', async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();

    render(<ChatInput onSend={onSend} isLoading={false} />);

    const canineButton = screen.getByText('Canino');

    // Select
    await user.click(canineButton);
    expect(canineButton).toHaveClass('bg-emerald-600');

    // Deselect
    await user.click(canineButton);
    expect(canineButton).toHaveClass('bg-slate-800');

    // Send without species
    const input = screen.getByPlaceholderText('Pergunte sobre um medicamento veterinário...');
    await user.type(input, 'Test{Enter}');

    expect(onSend).toHaveBeenCalledWith('Test', undefined);
  });
});
