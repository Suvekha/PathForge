/**
 * roadmapEngine.js
 * Rule-based personalized roadmap generation.
 * No external AI API required — logic driven by skill level, timeline, depth answers.
 */

// ── Phase templates per skill level ─────────────────────────
const PHASE_TEMPLATES = {
  beginner: [
    { label: 'Foundations',        ratio: 0.30 },
    { label: 'Core concepts',      ratio: 0.30 },
    { label: 'Hands-on practice',  ratio: 0.25 },
    { label: 'Mini project',       ratio: 0.15 },
  ],
  intermediate: [
    { label: 'Knowledge gaps',     ratio: 0.20 },
    { label: 'Advanced concepts',  ratio: 0.30 },
    { label: 'Real-world projects',ratio: 0.30 },
    { label: 'Review & polish',    ratio: 0.20 },
  ],
  advanced: [
    { label: 'Deep dive topics',   ratio: 0.25 },
    { label: 'Specialisation',     ratio: 0.30 },
    { label: 'Build & ship',       ratio: 0.30 },
    { label: 'Teach & document',   ratio: 0.15 },
  ],
};

// ── Task templates per phase ─────────────────────────────────
const TASK_POOL = {
  'Foundations': [
    { title: 'Set up your learning environment',   desc: 'Install tools, editors, and resources needed to start learning.',       hours: 1.5 },
    { title: 'Study core terminology',             desc: 'Learn the essential vocabulary and concepts used in this field.',        hours: 2   },
    { title: 'Complete a beginner tutorial',       desc: 'Follow a structured beginner guide from start to finish.',              hours: 3   },
    { title: 'Take notes on key concepts',         desc: 'Summarise what you\'ve learned in your own words.',                     hours: 1   },
    { title: 'Watch introductory videos',          desc: 'Watch 2–3 high-quality intro videos and take notes.',                   hours: 2   },
  ],
  'Core concepts': [
    { title: 'Study the fundamental principles',   desc: 'Dive into the primary theory and ideas behind this skill.',             hours: 2.5 },
    { title: 'Work through practice exercises',    desc: 'Solve structured exercises to reinforce core understanding.',           hours: 3   },
    { title: 'Read a recommended book chapter',    desc: 'Read and summarise a key chapter from a well-known resource.',          hours: 2   },
    { title: 'Attempt a small challenge',          desc: 'Try a small problem or task that tests what you\'ve learned so far.',   hours: 2   },
    { title: 'Review and fill knowledge gaps',     desc: 'Identify weak areas and revisit them with additional resources.',       hours: 1.5 },
  ],
  'Hands-on practice': [
    { title: 'Build a starter exercise project',  desc: 'Apply your knowledge by building something small but complete.',         hours: 3   },
    { title: 'Replicate an example from scratch', desc: 'Recreate a known example without looking at the solution.',              hours: 2.5 },
    { title: 'Join a community challenge',         desc: 'Participate in a forum, challenge, or study group activity.',           hours: 1.5 },
    { title: 'Debug and fix a broken example',    desc: 'Work through a broken example and document how you fixed it.',           hours: 2   },
    { title: 'Compare two approaches',            desc: 'Research and compare two techniques and note their trade-offs.',         hours: 1.5 },
  ],
  'Mini project': [
    { title: 'Plan your mini project',            desc: 'Define scope, goals, and timeline for a small project.',                 hours: 1   },
    { title: 'Build the core feature',            desc: 'Implement the primary functionality of your project.',                   hours: 3.5 },
    { title: 'Test and review your work',         desc: 'Test your project thoroughly and note improvements.',                    hours: 2   },
    { title: 'Document what you built',           desc: 'Write clear documentation or a summary of your project.',               hours: 1.5 },
  ],
  'Knowledge gaps': [
    { title: 'Self-assess your current skills',   desc: 'Take a short quiz or reflect on where your gaps are.',                  hours: 1   },
    { title: 'Study one gap area in depth',       desc: 'Pick one weak area and dedicate focused study time to it.',              hours: 3   },
    { title: 'Practice targeted exercises',        desc: 'Do exercises specifically targeting the areas you identified.',         hours: 2.5 },
    { title: 'Read an intermediate resource',     desc: 'Study an intermediate article, paper, or book chapter.',                hours: 2   },
  ],
  'Advanced concepts': [
    { title: 'Study an advanced topic in depth',  desc: 'Pick one advanced subtopic and do a thorough deep dive.',               hours: 3.5 },
    { title: 'Implement a non-trivial example',   desc: 'Build something that uses advanced techniques.',                         hours: 4   },
    { title: 'Read a research paper or spec',     desc: 'Study primary source material in this field.',                          hours: 2.5 },
    { title: 'Experiment with edge cases',        desc: 'Stress-test your understanding by exploring edge conditions.',           hours: 2   },
  ],
  'Real-world projects': [
    { title: 'Define a project with real scope',  desc: 'Plan a project that mirrors real-world use cases.',                     hours: 1.5 },
    { title: 'Build the first working version',   desc: 'Get an MVP of your project running end to end.',                        hours: 4   },
    { title: 'Refactor and improve quality',      desc: 'Review your code or work and improve its quality and structure.',       hours: 3   },
    { title: 'Get feedback from peers',           desc: 'Share your work and collect actionable feedback.',                      hours: 1.5 },
  ],
  'Review & polish': [
    { title: 'Review all topics covered',         desc: 'Go back through your notes and consolidate everything you\'ve learned.', hours: 2  },
    { title: 'Rebuild something from memory',     desc: 'Try to recreate a past project without looking at your notes.',          hours: 3  },
    { title: 'Prepare a portfolio piece',         desc: 'Polish one project to showcase your skills publicly.',                   hours: 3  },
    { title: 'Write a personal reflection',       desc: 'Summarise your progress and plan the next stage of learning.',           hours: 1  },
  ],
  'Deep dive topics': [
    { title: 'Study an expert-level concept',     desc: 'Pick a concept that experts use daily and master it fully.',             hours: 4  },
    { title: 'Read primary source material',      desc: 'Study original research papers, RFCs, or official specifications.',     hours: 3  },
    { title: 'Implement from scratch',            desc: 'Build a core component from scratch without relying on helpers.',        hours: 4  },
    { title: 'Benchmark and analyse',             desc: 'Measure and analyse performance or quality of your implementation.',     hours: 2.5},
  ],
  'Specialisation': [
    { title: 'Choose a specialisation path',      desc: 'Decide on a niche or sub-domain within this field to focus on.',        hours: 1  },
    { title: 'Complete a domain-specific project',desc: 'Build something that directly applies to your chosen specialisation.',  hours: 4  },
    { title: 'Study best practices in your niche',desc: 'Research how professionals approach this area at scale.',               hours: 2.5},
    { title: 'Connect with the community',        desc: 'Engage with experts — forums, conferences, open-source projects.',      hours: 2  },
  ],
  'Build & ship': [
    { title: 'Plan a production-quality project', desc: 'Define architecture, tech choices, and success criteria.',              hours: 2  },
    { title: 'Build and iterate rapidly',         desc: 'Get something working and iterate based on your own review.',           hours: 4  },
    { title: 'Deploy or publish your work',       desc: 'Make your project publicly accessible or shareable.',                   hours: 2.5},
    { title: 'Collect and act on feedback',       desc: 'Share your work and apply at least one round of feedback.',             hours: 2  },
  ],
  'Teach & document': [
    { title: 'Write a tutorial or guide',         desc: 'Explain a concept you\'ve mastered as if teaching a beginner.',         hours: 3  },
    { title: 'Create a reference document',       desc: 'Build a personal cheatsheet or reference doc for future use.',          hours: 2  },
    { title: 'Contribute to a community resource',desc: 'Answer questions, write a blog post, or contribute to open source.',   hours: 2.5},
    { title: 'Final portfolio review',            desc: 'Curate and polish your best work into a strong portfolio.',             hours: 2  },
  ],
};

// ── Milestone templates ──────────────────────────────────────
const MILESTONE_TEMPLATES = {
  beginner: [
    'Understand the fundamentals and complete your first exercise',
    'Build and finish a small practice project independently',
    'Complete the full roadmap and reflect on your learning journey',
  ],
  intermediate: [
    'Identify and close key knowledge gaps, study advanced concepts',
    'Complete a real-world project and get peer feedback',
    'Polish your work and prepare a portfolio-ready project',
  ],
  advanced: [
    'Master at least two expert-level topics with implementations',
    'Ship a production-quality project in your chosen specialisation',
    'Document your expertise and contribute back to the community',
  ],
};

// ── Hour scaling by weekly availability ─────────────────────
const HOUR_SCALE = {
  '1–3 hours':  0.6,
  '4–7 hours':  0.9,
  '8–15 hours': 1.1,
  '15+ hours':  1.3,
};

// ── Summary templates ────────────────────────────────────────
const buildSummary = (interestName, skillLevel, targetWeeks, goal) => {
  const levelText = skillLevel === 'beginner'
    ? 'starting from the ground up'
    : skillLevel === 'intermediate'
    ? 'building on your existing knowledge'
    : 'going deep into expert territory';

  const goalText = goal ? ` with a focus on ${goal.toLowerCase()}` : '';

  return `A ${targetWeeks}-week personalised roadmap for ${interestName}, ${levelText}${goalText}. Structured into clear phases with weekly tasks and monthly milestones to keep your progress measurable and consistent.`;
};

// ── Main generation function ─────────────────────────────────
const generateRoadmap = ({ interestName, skillLevel, targetWeeks, depthAnswers }) => {
  const level      = skillLevel || 'beginner';
  const phases     = PHASE_TEMPLATES[level] || PHASE_TEMPLATES.beginner;
  const hourScale  = HOUR_SCALE[depthAnswers?.time] || 1.0;
  const totalMonths = Math.max(1, Math.ceil(targetWeeks / 4));

  // Distribute weeks across phases
  const phaseWeeks = phases.map((p, i) => {
    const raw = Math.round(p.ratio * targetWeeks);
    return Math.max(1, raw);
  });

  // Adjust last phase so total = targetWeeks
  const allocated = phaseWeeks.reduce((s, w) => s + w, 0);
  phaseWeeks[phaseWeeks.length - 1] += (targetWeeks - allocated);

  // Build weekly tasks
  const weeklyTasks = [];
  let weekCursor = 1;

  phases.forEach((phase, phaseIdx) => {
    const weeksInPhase = phaseWeeks[phaseIdx];
    const pool = TASK_POOL[phase.label] || TASK_POOL['Foundations'];

    for (let w = 0; w < weeksInPhase; w++) {
      // Pick 3–4 tasks per week, cycling through the pool
      const taskCount = w % 2 === 0 ? 4 : 3;
      const tasks = [];

      for (let t = 0; t < taskCount; t++) {
        const template = pool[(w * taskCount + t) % pool.length];
        tasks.push({
          title:          template.title,
          description:    template.desc,
          estimatedHours: +(template.hours * hourScale).toFixed(1),
          taskOrder:      t + 1,
        });
      }

      weeklyTasks.push({ weekNumber: weekCursor, tasks });
      weekCursor++;
    }
  });

  // Build monthly milestones
  const milestoneTemplates = MILESTONE_TEMPLATES[level] || MILESTONE_TEMPLATES.beginner;
  const monthlyMilestones  = [];

  for (let m = 1; m <= totalMonths; m++) {
    const templateIdx = Math.min(m - 1, milestoneTemplates.length - 1);
    monthlyMilestones.push({
      monthNumber:  m,
      title:        `Month ${m} — ${phases[templateIdx]?.label || 'Progress checkpoint'}`,
      description:  milestoneTemplates[templateIdx],
    });
  }

  return {
    summary:          buildSummary(interestName, level, targetWeeks, depthAnswers?.goal),
    totalWeeks:       targetWeeks,
    weeklyTasks,
    monthlyMilestones,
  };
};

// ── Weekly message (static, rule-based) ─────────────────────
const generateWeeklyMessage = ({ userName, interests, weekSummaries }) => {
  const firstName   = userName?.split(' ')[0] || 'there';
  const totalPending = weekSummaries.reduce((s, w) => s + (w.pendingTasks || 0), 0);
  const totalDone    = weekSummaries.reduce((s, w) => s + (w.doneTasks    || 0), 0);
  const interestList = interests.join(', ');

  if (totalDone === 0) {
    return `Hey ${firstName}, this week is a fresh start — you have ${totalPending} task${totalPending !== 1 ? 's' : ''} waiting across ${interestList}. Pick one and make a start today!`;
  }
  if (totalPending === 0) {
    return `Incredible work, ${firstName}! You've cleared all your tasks this week across ${interestList}. Take a moment to appreciate how far you've come.`;
  }
  return `Great going, ${firstName}! You've completed ${totalDone} task${totalDone !== 1 ? 's' : ''} this week across ${interestList} with ${totalPending} still to go. Keep that momentum — you're doing brilliantly.`;
};

// ── Celebration message (static, rule-based) ─────────────────
const generateCelebration = ({ userName, taskTitle, streak, isMilestone }) => {
  const firstName = userName?.split(' ')[0] || 'there';

  if (isMilestone) {
    return `Outstanding achievement, ${firstName}! Hitting this milestone — "${taskTitle}" — is a huge step forward. You've earned this one. Keep going!`;
  }

  const streakMessages = [
    `Well done, ${firstName}! "${taskTitle}" is done. Every task you tick off builds real momentum.`,
    `Nice work, ${firstName}! You're on a ${streak}-day streak — "${taskTitle}" is in the books. Don't stop now!`,
    `${firstName}, you completed "${taskTitle}" and you're ${streak} days strong. This is how progress is made!`,
    `Another one down, ${firstName}! "${taskTitle}" complete. Your consistency is what separates you from the rest.`,
  ];

  return streakMessages[streak % streakMessages.length];
};

module.exports = { generateRoadmap, generateWeeklyMessage, generateCelebration };
