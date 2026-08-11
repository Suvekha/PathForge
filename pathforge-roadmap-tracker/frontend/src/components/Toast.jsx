import { useState, useCallback, createContext, useContext } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import confetti from 'canvas-confetti';

const ToastContext = createContext(null);

export const ToastProvider = ({ children }) => {
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((message, type = 'default', duration = 4000) => {
    const id = Date.now() + Math.random();
    setToasts(t => [...t, { id, message, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), duration);
  }, []);

  const celebrate = useCallback((message) => {
    // Fire confetti
    const fire = (particleRatio, opts) => {
      confetti({
        origin: { y: 0.7 },
        ...opts,
        particleCount: Math.floor(200 * particleRatio),
      });
    };
    fire(0.25, { spread: 26, startVelocity: 55, colors: ['#0d0d0d', '#2d6a4f', '#fef3c7'] });
    fire(0.2,  { spread: 60, colors: ['#0d0d0d', '#1d4ed8'] });
    fire(0.35, { spread: 100, decay: 0.91, scalar: 0.8, colors: ['#2d6a4f', '#b45309'] });
    fire(0.1,  { spread: 120, startVelocity: 25, decay: 0.92, scalar: 1.2 });
    fire(0.1,  { spread: 120, startVelocity: 45 });

    addToast(message, 'celebration', 6000);
  }, [addToast]);

  return (
    <ToastContext.Provider value={{ addToast, celebrate }}>
      {children}
      <div className="toast-container">
        <AnimatePresence>
          {toasts.map(t => (
            <motion.div
              key={t.id}
              className={`toast ${t.type}`}
              initial={{ opacity: 0, y: 20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0,  scale: 1 }}
              exit={{    opacity: 0, y: 10, scale: 0.95 }}
              transition={{ duration: 0.25 }}
            >
              {t.type === 'celebration' && (
                <div style={{ fontSize: '1.1rem', marginBottom: '0.25rem', fontFamily: 'Syne', fontWeight: 700 }}>
                  🎉 Nailed it!
                </div>
              )}
              <div style={{ fontSize: '0.875rem', lineHeight: 1.5 }}>{t.message}</div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = () => useContext(ToastContext);
