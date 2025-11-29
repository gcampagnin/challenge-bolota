import { useState } from 'react';
import { AuthProvider, useAuth } from '@/contexts/auth-context';
import { LoginPage } from '@/components/auth/login-page';
import { RegisterPage } from '@/components/auth/register-page';
import { ChatPage } from '@/components/chat';
import { Loader2 } from 'lucide-react';

type AuthView = 'login' | 'register';

function AppContent() {
  const { isAuthenticated, isLoading, loginWithToken } = useAuth();
  const [authView, setAuthView] = useState<AuthView>('login');

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="w-8 h-8 text-emerald-500 animate-spin" />
          <p className="text-slate-400 text-sm">Carregando...</p>
        </div>
      </div>
    );
  }

  if (isAuthenticated) {
    return <ChatPage />;
  }

  if (authView === 'register') {
    return (
      <RegisterPage
        onRegisterSuccess={(token, user) => {
          loginWithToken(token, user);
        }}
        onBackToLogin={() => setAuthView('login')}
      />
    );
  }

  return <LoginPage onGoToRegister={() => setAuthView('register')} />;
}

function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}

export default App;
