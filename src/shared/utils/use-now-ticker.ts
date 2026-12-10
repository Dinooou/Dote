import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/**
 * Mantém um objeto `Date` atualizado automaticamente a cada `intervalMs`
 * (padrão: 30 segundos — RF11) enquanto a tela estiver aberta, atualizando
 * também imediatamente quando o aplicativo volta ao primeiro plano.
 */
export function useNowTicker(intervalMs = 30_000): Date {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    setNow(new Date());

    const timerId = setInterval(() => {
      setNow(new Date());
    }, intervalMs);

    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setNow(new Date());
      }
    });

    return () => {
      clearInterval(timerId);
      subscription.remove();
    };
  }, [intervalMs]);

  return now;
}
