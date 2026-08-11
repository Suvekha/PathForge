import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import AppLayout from '../components/AppLayout';
import { useToast } from '../components/Toast';
import { roadmapApi } from '../api';

const DEPTH_QUESTIONS = [
  {
    id: 'goal',
    question: 'What is your primary goal with this skill?',
    options: ['Get a job / career change', 'Build personal projects', 'Academic / research', 'General curiosity & fun'],
  },
  {
    id: 'style',
    question: 'How do you prefer to learn?',
    options: ['Videos & tutorials', 'Books & documentation', 'Hands-on projects', 'Mix of everything'],
  },
  {
    id: 'depth',
    question: 'How deep do you want to go?',
    options: ['Surface-level overview', 'Solid working knowledge', 'Professional-grade mastery', 'Expert / cutting-edge'],
  },
  {
    id: 'time',
    question: 'How many hours per week can you dedicate?',
    options: ['1–3 hours', '4–7 hours', '8–15 hours', '15+ hours'],
  },
];

const SKILL_LEVELS = [
  { value: 'beginner',     label: 'Beginner',     desc: 'Little to no prior knowledge' },
  { value: 'intermediate', label: 'Intermediate',  desc: 'Some experience, want to level up' },
  { value: 'advanced',     label: 'Advanced',      desc: 'Strong foundation, going deep' },
];

const STEP_LABELS = ['Interest', 'Your level', 'Timeline', 'Your goals', 'Review'];

export default function OnboardingPage() {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({
    interestName: '',
    skillLevel:   '',
    targetWeeks:  12,
    depthAnswers: {},
  });
  const [loading, setLoading] = useState(false);
  const { addToast, celebrate } = useToast();
  const navigate = useNavigate();

  const next = () => setStep(s => s + 1);
  const back = () => setStep(s => s - 1);

  const setAnswer = (id, val) =>
    setForm(f => ({ ...f, depthAnswers: { ...f.depthAnswers, [id]: val } }));

  const handleSubmit = async () => {
    setLoading(true);
    try {
      const { data } = await roadmapApi.createInterest(form);
      if (data.success) {
        celebrate(`Your ${form.interestName} roadmap is ready! Let's get started.`);
        setTimeout(() => navigate('/dashboard'), 1500);
      }
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to generate roadmap. Try again.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const progress = ((step) / (STEP_LABELS.length - 1)) * 100;

  return (
    <AppLayout>
      <div style={{ maxWidth: '600px' }} className="fade-up">

        {/* Header */}
        <div style={{ marginBottom: '2.5rem' }}>
          <h1 style={{ fontSize: '1.75rem', marginBottom: '0.4rem' }}>Add a new interest</h1>
          <p style={{ color: 'var(--ink-3)', fontSize: '0.9rem' }}>
            Answer a few quick questions and we'll generate your personalized roadmap.
          </p>
        </div>

        {/* Step indicators */}
        <div style={{ display: 'flex', gap: '8px', marginBottom: '2.5rem', alignItems: 'center' }}>
          {STEP_LABELS.map((label, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: i < STEP_LABELS.length - 1 ? 1 : 'none' }}>
              <div style={{
                width: '28px', height: '28px',
                borderRadius: '50%',
                background: i <= step ? 'var(--ink)' : 'var(--paper-3)',
                color: i <= step ? 'white' : 'var(--ink-4)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '0.75rem',
                fontWeight: 700,
                flexShrink: 0,
                transition: 'all 0.3s',
              }}>
                {i < step ? '✓' : i + 1}
              </div>
              {i < STEP_LABELS.length - 1 && (
                <div style={{
                  flex: 1, height: '2px',
                  background: i < step ? 'var(--ink)' : 'var(--paper-3)',
                  transition: 'background 0.3s',
                }} />
              )}
            </div>
          ))}
        </div>

        {/* Step content */}
        <div className="card" style={{ minHeight: '340px', display: 'flex', flexDirection: 'column' }}>
          <AnimatePresence mode="wait">
            <motion.div
              key={step}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.25 }}
              style={{ flex: 1, display: 'flex', flexDirection: 'column' }}
            >

              {/* Step 0: Interest name */}
              {step === 0 && (
                <div>
                  <h2 style={{ fontSize: '1.3rem', marginBottom: '0.5rem' }}>What do you want to learn?</h2>
                  <p style={{ color: 'var(--ink-3)', fontSize: '0.875rem', marginBottom: '1.75rem' }}>
                    Be as specific as you like — "React.js", "Piano", "Machine Learning", "French cooking"
                  </p>
                  <div className="form-group">
                    <label>Interest or skill</label>
                    <input
                      autoFocus
                      placeholder="e.g. Machine Learning, Guitar, Graphic Design..."
                      value={form.interestName}
                      onChange={e => setForm(f => ({ ...f, interestName: e.target.value }))}
                      onKeyDown={e => e.key === 'Enter' && form.interestName.trim() && next()}
                      style={{ fontSize: '1.05rem', padding: '0.85rem 1rem' }}
                    />
                  </div>
                </div>
              )}

              {/* Step 1: Skill level */}
              {step === 1 && (
                <div>
                  <h2 style={{ fontSize: '1.3rem', marginBottom: '0.5rem' }}>
                    Your current level in <em style={{ fontStyle: 'italic', color: 'var(--ink-3)' }}>{form.interestName}</em>
                  </h2>
                  <p style={{ color: 'var(--ink-3)', fontSize: '0.875rem', marginBottom: '1.75rem' }}>
                    This shapes where your roadmap starts.
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    {SKILL_LEVELS.map(({ value, label, desc }) => (
                      <button
                        key={value}
                        onClick={() => { setForm(f => ({ ...f, skillLevel: value })); }}
                        style={{
                          padding: '1rem 1.25rem',
                          border: `2px solid ${form.skillLevel === value ? 'var(--ink)' : 'var(--paper-3)'}`,
                          borderRadius: '12px',
                          background: form.skillLevel === value ? 'var(--ink)' : 'white',
                          color: form.skillLevel === value ? 'white' : 'var(--ink)',
                          cursor: 'pointer',
                          textAlign: 'left',
                          transition: 'all 0.15s',
                        }}
                      >
                        <div style={{ fontWeight: 600, fontSize: '0.95rem', marginBottom: '0.2rem' }}>{label}</div>
                        <div style={{ fontSize: '0.8rem', opacity: 0.65 }}>{desc}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Step 2: Timeline */}
              {step === 2 && (
                <div>
                  <h2 style={{ fontSize: '1.3rem', marginBottom: '0.5rem' }}>How long do you have?</h2>
                  <p style={{ color: 'var(--ink-3)', fontSize: '0.875rem', marginBottom: '2rem' }}>
                    We'll design a realistic schedule to fit your timeline.
                  </p>
                  <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
                    <div style={{ fontSize: '3.5rem', fontFamily: 'Syne', fontWeight: 800 }}>
                      {form.targetWeeks}
                    </div>
                    <div style={{ color: 'var(--ink-3)', fontSize: '0.9rem' }}>weeks</div>
                  </div>
                  <input
                    type="range"
                    min="2" max="52" step="1"
                    value={form.targetWeeks}
                    onChange={e => setForm(f => ({ ...f, targetWeeks: +e.target.value }))}
                    style={{
                      width: '100%', cursor: 'pointer',
                      accentColor: 'var(--ink)',
                    }}
                  />
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--ink-4)', fontSize: '0.78rem', marginTop: '0.5rem' }}>
                    <span>2 weeks</span>
                    <span>≈ {Math.round(form.targetWeeks / 4)} months</span>
                    <span>52 weeks</span>
                  </div>

                  {/* Quick picks */}
                  <div style={{ display: 'flex', gap: '8px', marginTop: '1.5rem', flexWrap: 'wrap' }}>
                    {[4, 8, 12, 16, 24, 36, 52].map(w => (
                      <button
                        key={w}
                        onClick={() => setForm(f => ({ ...f, targetWeeks: w }))}
                        style={{
                          padding: '0.35rem 0.85rem',
                          border: `1.5px solid ${form.targetWeeks === w ? 'var(--ink)' : 'var(--paper-3)'}`,
                          borderRadius: '999px',
                          background: form.targetWeeks === w ? 'var(--ink)' : 'white',
                          color: form.targetWeeks === w ? 'white' : 'var(--ink-3)',
                          fontSize: '0.8rem',
                          cursor: 'pointer',
                          transition: 'all 0.15s',
                        }}
                      >
                        {w}w
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Step 3: Depth questions */}
              {step === 3 && (
                <div>
                  <h2 style={{ fontSize: '1.3rem', marginBottom: '0.5rem' }}>Tell us more about your goals</h2>
                  <p style={{ color: 'var(--ink-3)', fontSize: '0.875rem', marginBottom: '1.75rem' }}>
                    This helps us fine-tune every task and milestone for you.
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                    {DEPTH_QUESTIONS.map(q => (
                      <div key={q.id}>
                        <div style={{ fontSize: '0.875rem', fontWeight: 600, marginBottom: '0.6rem' }}>{q.question}</div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                          {q.options.map(opt => (
                            <button
                              key={opt}
                              onClick={() => setAnswer(q.id, opt)}
                              style={{
                                padding: '0.4rem 0.9rem',
                                border: `1.5px solid ${form.depthAnswers[q.id] === opt ? 'var(--ink)' : 'var(--paper-3)'}`,
                                borderRadius: '999px',
                                background: form.depthAnswers[q.id] === opt ? 'var(--ink)' : 'white',
                                color: form.depthAnswers[q.id] === opt ? 'white' : 'var(--ink)',
                                fontSize: '0.825rem',
                                cursor: 'pointer',
                                transition: 'all 0.15s',
                                fontFamily: 'DM Sans',
                              }}
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Step 4: Review */}
              {step === 4 && (
                <div>
                  <h2 style={{ fontSize: '1.3rem', marginBottom: '0.5rem' }}>Ready to generate your roadmap</h2>
                  <p style={{ color: 'var(--ink-3)', fontSize: '0.875rem', marginBottom: '1.75rem' }}>
                    Here's what we'll build for you:
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1.5rem' }}>
                    {[
                      ['Interest',    form.interestName],
                      ['Level',       form.skillLevel],
                      ['Timeline',    `${form.targetWeeks} weeks (~${Math.round(form.targetWeeks / 4)} months)`],
                      ['Goal',        form.depthAnswers['goal'] || '—'],
                      ['Learn style', form.depthAnswers['style'] || '—'],
                      ['Depth',       form.depthAnswers['depth'] || '—'],
                      ['Weekly time', form.depthAnswers['time'] || '—'],
                    ].map(([k, v]) => (
                      <div key={k} style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '0.875rem',
                        padding: '0.6rem 0',
                        borderBottom: '1px solid var(--paper-2)',
                      }}>
                        <span style={{ color: 'var(--ink-3)' }}>{k}</span>
                        <span style={{ fontWeight: 500, maxWidth: '240px', textAlign: 'right' }}>{v}</span>
                      </div>
                    ))}
                  </div>

                  {loading && (
                    <div style={{
                      background: 'var(--paper-2)',
                      borderRadius: '12px',
                      padding: '1.25rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.75rem',
                      marginBottom: '1rem',
                    }}>
                      <div className="spinner spinner-dark" />
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>Generating your personalized roadmap...</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--ink-3)' }}>Claude AI is crafting your week-by-week schedule</div>
                      </div>
                    </div>
                  )}
                </div>
              )}

            </motion.div>
          </AnimatePresence>

          {/* Navigation buttons */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            marginTop: '2rem',
            paddingTop: '1.25rem',
            borderTop: '1px solid var(--paper-2)',
          }}>
            <button
              className="btn btn-ghost"
              onClick={back}
              disabled={step === 0}
              style={{ visibility: step === 0 ? 'hidden' : 'visible' }}
            >
              ← Back
            </button>

            {step < 4 ? (
              <button
                className="btn btn-primary"
                onClick={next}
                disabled={
                  (step === 0 && !form.interestName.trim()) ||
                  (step === 1 && !form.skillLevel) ||
                  (step === 3 && Object.keys(form.depthAnswers).length < DEPTH_QUESTIONS.length)
                }
              >
                Continue →
              </button>
            ) : (
              <button
                className="btn btn-primary"
                onClick={handleSubmit}
                disabled={loading}
                style={{ minWidth: '180px', justifyContent: 'center' }}
              >
                {loading
                  ? <><div className="spinner" style={{ width: '16px', height: '16px' }} /> Generating...</>
                  : 'Generate my roadmap ✦'
                }
              </button>
            )}
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
