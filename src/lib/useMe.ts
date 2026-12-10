import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError, type Me } from './webApi';

/** Loads the session; sends signed-out visitors to login and back. */
export function useMe() {
  const navigate = useNavigate();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api<Me>('/api/auth/me').then(setMe).catch((e) => {
      if (e instanceof ApiError && e.status === 401) navigate(`/login?next=${encodeURIComponent(window.location.pathname)}`, { replace: true });
      else setError('We could not load your account. Check your connection and try again.');
    });
  }, [navigate]);
  return { me, error };
}
