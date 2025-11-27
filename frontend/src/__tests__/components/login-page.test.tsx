import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuthProvider } from '@/contexts/auth-context';
import { LoginPage } from '@/components/auth/login-page';
import { mockFetch } from '../setup';

describe('LoginPage', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  const renderLoginPage = () => {
    return render(
      <AuthProvider>
        <LoginPage />
      </AuthProvider>
    );
  };

  it('renders login form', () => {
    renderLoginPage();

    expect(screen.getByText('Bolota')).toBeInTheDocument();
    expect(screen.getByText('Assistente Veterinário Inteligente')).toBeInTheDocument();
    expect(screen.getByLabelText('Usuário')).toBeInTheDocument();
    expect(screen.getByLabelText('Senha')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument();
  });

  it('shows validation error when fields are empty', async () => {
    const user = userEvent.setup();
    renderLoginPage();

    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(screen.getByText('Preencha todos os campos.')).toBeInTheDocument();
  });

  it('calls login API with credentials', async () => {
    const user = userEvent.setup();
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        token: 'test-token',
        user: {
          id: 'user-1',
          username: 'vet1',
          name: 'Dr. Veterinário',
          role: 'veterinary',
        },
      }),
    });

    renderLoginPage();

    await user.type(screen.getByLabelText('Usuário'), 'vet1');
    await user.type(screen.getByLabelText('Senha'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        '/auth/login',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ username: 'vet1', password: 'password123' }),
        })
      );
    });
  });

  it('shows error message on invalid credentials', async () => {
    const user = userEvent.setup();
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      json: async () => ({ error: 'Invalid credentials' }),
    });

    renderLoginPage();

    await user.type(screen.getByLabelText('Usuário'), 'invalid');
    await user.type(screen.getByLabelText('Senha'), 'wrong');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    await waitFor(() => {
      expect(
        screen.getByText('Credenciais inválidas. Verifique seu usuário e senha.')
      ).toBeInTheDocument();
    });
  });

  it('shows loading state while logging in', async () => {
    const user = userEvent.setup();
    let resolvePromise: (value: unknown) => void;
    const pendingPromise = new Promise((resolve) => {
      resolvePromise = resolve;
    });

    mockFetch.mockReturnValueOnce(pendingPromise);

    renderLoginPage();

    await user.type(screen.getByLabelText('Usuário'), 'vet1');
    await user.type(screen.getByLabelText('Senha'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(screen.getByText('Entrando...')).toBeInTheDocument();
    expect(screen.getByRole('button')).toBeDisabled();

    // Resolve the promise and wait for state updates to complete
    await act(async () => {
      resolvePromise!({
        ok: true,
        json: async () => ({
          token: 'test-token',
          user: { id: '1', username: 'vet1', name: 'Dr. Vet', role: 'veterinary' },
        }),
      });
    });

    // Wait for loading state to be cleared
    await waitFor(() => {
      expect(screen.queryByText('Entrando...')).not.toBeInTheDocument();
    });
  });
});
