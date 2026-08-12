import { createContext, useContext, useState, useEffect } from 'react';
import { authApi } from '../api';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user,    setUser]    = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const stored = localStorage.getItem('rmt_user');
    const token  = localStorage.getItem('rmt_token');
    if (stored && token) {
      setUser(JSON.parse(stored));
    }
    setLoading(false);
  }, []);

  const login = ({ token, user: u }) => {
    localStorage.setItem('rmt_token', token);
    localStorage.setItem('rmt_user',  JSON.stringify(u));
    setUser(u);
  };

  const logout = () => {
    localStorage.removeItem('rmt_token');
    localStorage.removeItem('rmt_user');
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
