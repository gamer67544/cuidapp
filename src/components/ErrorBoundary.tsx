import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    let message = 'Ocurrió un error inesperado al cargar la aplicación.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string; path?: string };
      if (parsed?.error) {
        if (parsed.error.toLowerCase().includes('quota')) {
          message = 'Se alcanzó el límite diario gratuito de base de datos. Se restablece a medianoche (hora del Pacífico).';
        } else if (parsed.error.toLowerCase().includes('permission')) {
          message = 'No tienes permisos para completar esta operación. Verifica tu sesión e inténtalo de nuevo.';
        } else {
          message = parsed.error;
        }
      }
    } catch {
      if (error.message) message = error.message;
    }
    return { hasError: true, message };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh flex items-center justify-center p-5">
          <div className="w-full max-w-md rounded-3xl border border-red-500/40 bg-[#0d1410] p-6 text-center shadow-2xl">
            <h1 className="text-2xl font-black text-red-400 mb-2">Algo salió mal</h1>
            <p className="text-sm text-[#9eb0a6] mb-5">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full rounded-2xl bg-[#00c853] px-4 py-3 font-extrabold text-white hover:bg-[#009624] transition"
            >
              Recargar aplicación
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
