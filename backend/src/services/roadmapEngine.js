/**
 * roadmapEngine.js
 * Deterministic, rule-based personalized roadmap generation.
 * No external AI APIs, LLMs, TF-IDF, Cosine Similarity, or ML models.
 */

// ── Phase templates per skill level ─────────────────────────
const PHASE_TEMPLATES = {
  beginner: [
    { key: 'foundations', label: 'Foundations',       ratio: 0.30 },
    { key: 'core',        label: 'Core concepts',     ratio: 0.30 },
    { key: 'practice',    label: 'Hands-on practice', ratio: 0.25 },
    { key: 'capstone',    label: 'Mini project',      ratio: 0.15 },
  ],
  intermediate: [
    { key: 'foundations', label: 'Knowledge gaps',      ratio: 0.20 },
    { key: 'core',        label: 'Advanced concepts',   ratio: 0.30 },
    { key: 'practice',    label: 'Real-world projects', ratio: 0.30 },
    { key: 'capstone',    label: 'Review & polish',     ratio: 0.20 },
  ],
  advanced: [
    { key: 'foundations', label: 'Deep dive topics', ratio: 0.25 },
    { key: 'core',        label: 'Specialisation',   ratio: 0.30 },
    { key: 'practice',    label: 'Build & ship',     ratio: 0.30 },
    { key: 'capstone',    label: 'Teach & document', ratio: 0.15 },
  ],
};

// ── Depth adjustments applied to phase ratios ────────────────
const DEPTH_PROFILES = {
  'surface-level overview': {
    label: 'overview',
    ratioBias: { foundations: 0.08, core: 0.02, practice: -0.05, capstone: -0.05 },
    hourMultiplier: 0.85,
    difficultyTag: 'core',
  },
  'solid working knowledge': {
    label: 'working proficiency',
    ratioBias: { foundations: 0, core: 0, practice: 0, capstone: 0 },
    hourMultiplier: 1.0,
    difficultyTag: 'applied',
  },
  'professional-grade mastery': {
    label: 'professional mastery',
    ratioBias: { foundations: -0.05, core: 0.05, practice: 0.05, capstone: -0.05 },
    hourMultiplier: 1.15,
    difficultyTag: 'production-grade',
  },
  'expert / cutting-edge': {
    label: 'expert mastery',
    ratioBias: { foundations: -0.05, core: 0.05, practice: 0.0, capstone: 0.0 },
    hourMultiplier: 1.25,
    difficultyTag: 'expert-level',
  },
};

// ── Learning style descriptors ───────────────────────────────
const STYLE_PROFILES = {
  'videos & tutorials': {
    studyAction: 'Watch a guided tutorial on',
    studyDetail: 'Follow along step-by-step and pause to reproduce key examples.',
    practiceLead: 'Reproduce and extend a walkthrough example',
  },
  'books & documentation': {
    studyAction: 'Read official docs or a textbook chapter on',
    studyDetail: 'Summarise core definitions, edge cases, and reference patterns in your notes.',
    practiceLead: 'Work through structured reference exercises',
  },
  'hands-on projects': {
    studyAction: 'Explore by building a focused lab on',
    studyDetail: 'Learn concepts directly through trial, debugging, and incremental iteration.',
    practiceLead: 'Build an unguided practical exercise',
  },
  'mix of everything': {
    studyAction: 'Study a balanced guide and reference on',
    studyDetail: 'Combine conceptual reading or video walkthroughs with immediate practice.',
    practiceLead: 'Apply concepts in a mixed drill and mini-build',
  },
};

// ── Goal framing ─────────────────────────────────────────────
const GOAL_PROFILES = {
  'get a job / career change': {
    focusPhrase: 'career and interview readiness',
    capstoneFocus: 'portfolio-ready deliverable with clear problem framing and results',
  },
  'build personal projects': {
    focusPhrase: 'building personal projects',
    capstoneFocus: 'working personal project you can extend and share',
  },
  'academic / research': {
    focusPhrase: 'academic depth and structured analysis',
    capstoneFocus: 'well-documented study, experiment, or technical report',
  },
  'general curiosity & fun': {
    focusPhrase: 'enjoyable exploration and steady skill-building',
    capstoneFocus: 'creative showcase piece you enjoyed building',
  },
};

// ── Weekly availability budgets (normalized dash-insensitive) ─
const TIME_BUDGETS = {
  '1-3 hours':  { scale: 0.55, targetWeeklyHours: 2.5, tasksPerWeek: 2 },
  '4-7 hours':  { scale: 0.85, targetWeeklyHours: 5.5, tasksPerWeek: 3 },
  '8-15 hours': { scale: 1.15, targetWeeklyHours: 11.0, tasksPerWeek: 4 },
  '15+ hours':  { scale: 1.45, targetWeeklyHours: 16.5, tasksPerWeek: 4 },
};

// ── Domain taxonomy (rule-based keyword matching) ────────────
const DOMAIN_PROFILES = [
  {
    name: 'data-ml',
    keywords: ['machine learning', 'deep learning', 'data science', 'artificial intelligence', 'neural', 'nlp', 'computer vision', 'statistics', 'analytics', 'scikit', 'tensorflow', 'pytorch'],
    artifact: 'experiment or dataset pipeline',
    environment: 'notebooks, datasets, and evaluation metrics',
    coreFocus: 'algorithms, feature engineering, and validation',
    practiceVerb: 'train, evaluate, and tune',
    reviewNoun: 'model assumptions, metrics, and error cases',
  },
  {
    name: 'software',
    keywords: ['python', 'javascript', 'typescript', 'react', 'node', 'java', 'c++', 'c#', 'rust', 'golang', 'go ', 'sql', 'oracle', 'pl/sql', 'database', 'web', 'backend', 'frontend', 'api', 'programming', 'coding', 'software', 'devops', 'docker', 'linux'],
    artifact: 'working module or application',
    environment: 'editor, runtime, version control, and debugger',
    coreFocus: 'syntax, architecture, data flow, and debugging',
    practiceVerb: 'implement, test, and refactor',
    reviewNoun: 'code quality, edge cases, and performance',
  },
  {
    name: 'design',
    keywords: ['design', 'ui', 'ux', 'figma', 'graphic', 'typography', 'branding', 'illustration', '3d', 'animation', 'photography', 'video editing'],
    artifact: 'visual piece or interactive prototype',
    environment: 'design workspace, reference library, and asset kit',
    coreFocus: 'composition, hierarchy, color, and usability',
    practiceVerb: 'sketch, compose, and critique',
    reviewNoun: 'layout balance, accessibility, and user feedback',
  },
  {
    name: 'craft-music',
    keywords: ['guitar', 'piano', 'violin', 'drums', 'music', 'singing', 'cooking', 'baking', 'culinary', 'drawing', 'painting', 'chess', 'woodworking'],
    artifact: 'practice piece or showcase dish',
    environment: 'dedicated practice setup and reference repertoire',
    coreFocus: 'technique, rhythm or timing, and foundational drills',
    practiceVerb: 'practise and refine',
    reviewNoun: 'consistency, technique accuracy, and pacing',
  },
  {
    name: 'language-business',
    keywords: ['french', 'spanish', 'japanese', 'german', 'mandarin', 'english', 'language', 'writing', 'finance', 'accounting', 'marketing', 'management', 'economics', 'history'],
    artifact: 'structured brief, conversation, or case study',
    environment: 'glossary, curated readings, and spaced-repetition deck',
    coreFocus: 'core vocabulary, frameworks, and structured comprehension',
    practiceVerb: 'draft, analyse, and articulate',
    reviewNoun: 'clarity, recall accuracy, and real-world usage',
  },
];

const DEFAULT_DOMAIN = {
  name: 'general',
  artifact: 'complete mini-project',
  environment: 'study workspace, tools, and curated resources',
  coreFocus: 'essential principles, terminology, and core workflows',
  practiceVerb: 'apply, test, and refine',
  reviewNoun: 'key concepts, weak spots, and practical output',
};

// ── Normalization helpers ────────────────────────────────────
const normalizeKey = (val) =>
  typeof val === 'string'
    ? val.trim().toLowerCase().replace(/[\u2012\u2013\u2014\u2015\u2212]/g, '-').replace(/\s+/g, ' ')
    : '';

const resolveTimeBudget = (rawTime) => {
  const norm = normalizeKey(rawTime);
  if (TIME_BUDGETS[norm]) return TIME_BUDGETS[norm];
  if (/1\s*-\s*3/.test(norm))  return TIME_BUDGETS['1-3 hours'];
  if (/4\s*-\s*7/.test(norm))  return TIME_BUDGETS['4-7 hours'];
  if (/8\s*-\s*15/.test(norm)) return TIME_BUDGETS['8-15 hours'];
  if (/15\s*\+/.test(norm))    return TIME_BUDGETS['15+ hours'];
  return { scale: 1.0, targetWeeklyHours: 8.0, tasksPerWeek: 3 };
};

const resolveDomain = (interestName) => {
  const lower = normalizeKey(interestName);
  for (const profile of DOMAIN_PROFILES) {
    if (profile.keywords.some((kw) => lower.includes(kw))) {
      return profile;
    }
  }
  return DEFAULT_DOMAIN;
};

// ── Phase week allocation (handles targetWeeks >= 1 cleanly) ─
const allocatePhaseWeeks = (phases, targetWeeks, depthProfile) => {
  // Compute adjusted ratios summing to 1.0
  const rawRatios = phases.map((p) => {
    const bias = depthProfile.ratioBias[p.key] || 0;
    return Math.max(0.05, p.ratio + bias);
  });
  const ratioSum = rawRatios.reduce((s, r) => s + r, 0);
  const ratios = rawRatios.map((r) => r / ratioSum);

  // Short sprints (< 4 weeks) compress all 4 phases into available weeks
  if (targetWeeks < phases.length) {
    if (targetWeeks === 1) {
      return [{ weekNumber: 1, phaseLabel: `${phases[0].label} & ${phases[3].label}`, phaseKeys: ['foundations', 'core', 'practice', 'capstone'] }];
    }
    if (targetWeeks === 2) {
      return [
        { weekNumber: 1, phaseLabel: `${phases[0].label} & ${phases[1].label}`, phaseKeys: ['foundations', 'core'] },
        { weekNumber: 2, phaseLabel: `${phases[2].label} & ${phases[3].label}`, phaseKeys: ['practice', 'capstone'] },
      ];
    }
    // targetWeeks === 3
    return [
      { weekNumber: 1, phaseLabel: phases[0].label, phaseKeys: ['foundations'] },
      { weekNumber: 2, phaseLabel: `${phases[1].label} & ${phases[2].label}`, phaseKeys: ['core', 'practice'] },
      { weekNumber: 3, phaseLabel: phases[3].label, phaseKeys: ['capstone'] },
    ];
  }

  // targetWeeks >= 4: Hamilton (largest remainder) apportionment with floor >= 1 per phase
  const ideals = ratios.map((r) => r * targetWeeks);
  const counts = ideals.map((ideal) => Math.max(1, Math.floor(ideal)));
  let total = counts.reduce((s, c) => s + c, 0);

  while (total > targetWeeks) {
    let bestIdx = -1;
    let maxExcess = -Infinity;
    for (let i = 0; i < counts.length; i++) {
      if (counts[i] > 1) {
        const excess = counts[i] - ideals[i];
        if (excess > maxExcess) {
          maxExcess = excess;
          bestIdx = i;
        }
      }
    }
    if (bestIdx === -1) break;
    counts[bestIdx]--;
    total--;
  }

  while (total < targetWeeks) {
    let bestIdx = 0;
    let maxDeficit = -Infinity;
    for (let i = 0; i < counts.length; i++) {
      const deficit = ideals[i] - counts[i];
      if (deficit > maxDeficit) {
        maxDeficit = deficit;
        bestIdx = i;
      }
    }
    counts[bestIdx]++;
    total++;
  }

  const weekAssignments = [];
  let weekNumber = 1;
  phases.forEach((phase, idx) => {
    for (let w = 0; w < counts[idx]; w++) {
      weekAssignments.push({
        weekNumber,
        phaseLabel: phase.label,
        phaseKeys: [phase.key],
        phaseWeekIndex: w,
        phaseWeekCount: counts[idx],
      });
      weekNumber++;
    }
  });

  return weekAssignments;
};

// ── Domain + level + style task builders ─────────────────────
const buildPhaseTaskPool = ({ phaseKey, topic, level, domain, styleProfile, depthProfile, goalProfile }) => {
  const levelAdj = level === 'beginner' ? 'introductory' : level === 'intermediate' ? 'intermediate' : 'advanced';

  const pools = {
    foundations: [
      {
        title: `Set up your ${topic} workspace`,
        desc: `Prepare your ${domain.environment} so you can practice ${topic} smoothly without setup friction.`,
        hours: 1.5,
      },
      {
        title: `${styleProfile.studyAction} ${topic} fundamentals`,
        desc: `Focus on ${levelAdj} ${domain.coreFocus} for ${topic}. ${styleProfile.studyDetail}`,
        hours: 2.5,
      },
      {
        title: `Map key ${topic} terminology and mental models`,
        desc: `Create a structured summary of core ${topic} concepts tailored to ${depthProfile.label}.`,
        hours: 1.5,
      },
      {
        title: `Complete a starter ${topic} diagnostic exercise`,
        desc: `${styleProfile.practiceLead} in ${topic} to verify your baseline and surface early gaps.`,
        hours: 2.0,
      },
      {
        title: `Review ${topic} foundational pitfalls`,
        desc: `Identify common ${levelAdj} mistakes in ${topic} and write short notes on how to avoid them.`,
        hours: 1.5,
      },
    ],
    core: [
      {
        title: `${styleProfile.studyAction} ${depthProfile.difficultyTag} ${topic} techniques`,
        desc: `Dive deeper into ${topic} ${domain.coreFocus} with emphasis on ${goalProfile.focusPhrase}. ${styleProfile.studyDetail}`,
        hours: 3.0,
      },
      {
        title: `Practice structured ${topic} problem sets`,
        desc: `Work through ${levelAdj} ${topic} exercises to build fluency without relying on hints.`,
        hours: 2.5,
      },
      {
        title: `Analyse a real ${topic} case or reference`,
        desc: `Break down a well-regarded ${topic} example and document how its parts fit together.`,
        hours: 2.0,
      },
      {
        title: `Compare two approaches in ${topic}`,
        desc: `Evaluate trade-offs between alternative ${topic} methods and note when each works best.`,
        hours: 2.0,
      },
      {
        title: `Consolidate ${topic} core concepts`,
        desc: `Revisit difficult ${topic} subtopics and verify understanding with self-test questions.`,
        hours: 2.0,
      },
    ],
    practice: [
      {
        title: `Build a focused ${topic} ${domain.artifact}`,
        desc: `Create a ${depthProfile.difficultyTag} ${domain.artifact} using your ${topic} skills — ${domain.practiceVerb} iteratively.`,
        hours: 3.5,
      },
      {
        title: `Reproduce a ${topic} pattern from scratch`,
        desc: `Recreate an important ${topic} workflow unaided, then compare against reference solutions.`,
        hours: 2.5,
      },
      {
        title: `Diagnose and fix ${topic} edge cases`,
        desc: `Stress-test your ${topic} work by introducing tricky scenarios and documenting the fixes.`,
        hours: 2.0,
      },
      {
        title: `Iterate on ${topic} ${domain.reviewNoun}`,
        desc: `Review your recent ${topic} work critically and apply targeted improvements.`,
        hours: 2.0,
      },
      {
        title: `Timed ${topic} synthesis drill`,
        desc: `Complete a time-boxed ${topic} challenge simulating real constraints for ${goalProfile.focusPhrase}.`,
        hours: 2.0,
      },
    ],
    capstone: [
      {
        title: `Plan your culminating ${topic} ${domain.artifact}`,
        desc: `Define clear scope, milestones, and quality criteria for a ${goalProfile.capstoneFocus}.`,
        hours: 1.5,
      },
      {
        title: `Execute and refine the main ${topic} deliverable`,
        desc: `${domain.practiceVerb.charAt(0).toUpperCase() + domain.practiceVerb.slice(1)} your primary ${topic} ${domain.artifact} end to end.`,
        hours: 3.5,
      },
      {
        title: `Review ${topic} ${domain.reviewNoun}`,
        desc: `Conduct a thorough quality pass on your ${topic} deliverable and fix remaining weaknesses.`,
        hours: 2.0,
      },
      {
        title: `Document and present your ${topic} work`,
        desc: `Write a concise breakdown of what you built, decisions made, and next steps in ${topic}.`,
        hours: 2.0,
      },
    ],
  };

  return pools[phaseKey] || pools.foundations;
};

// ── Summary builder ──────────────────────────────────────────
const buildSummary = ({ topic, skillLevel, targetWeeks, goal, depthLabel, style }) => {
  const levelText = skillLevel === 'beginner'
    ? 'starting from the ground up'
    : skillLevel === 'intermediate'
    ? 'building on your existing foundation'
    : 'pushing into advanced specialization';

  const goalText = goal ? ` focused on ${goal.toLowerCase()}` : '';
  const styleText = style ? `, tailored for ${style.toLowerCase()}` : '';

  return `A ${targetWeeks}-week personalised ${topic} roadmap (${depthLabel}), ${levelText}${goalText}${styleText}. Structured into clear phases with weekly tasks and monthly milestones.`;
};

// ── Monthly milestone builder (unique per month, no >3m repeats) ─
const buildMonthlyMilestones = ({ totalMonths, targetWeeks, weekAssignments, topic, skillLevel, domain, goalProfile }) => {
  const milestones = [];
  const levelFocus = skillLevel === 'beginner'
    ? 'foundational fluency'
    : skillLevel === 'intermediate'
    ? 'applied independence'
    : 'expert-level execution';

  for (let m = 1; m <= totalMonths; m++) {
    const startWk = (m - 1) * 4 + 1;
    const endWk = Math.min(m * 4, targetWeeks);
    const monthWeeks = weekAssignments.filter((w) => w.weekNumber >= startWk && w.weekNumber <= endWk);
    const uniqueLabels = [...new Set(monthWeeks.map((w) => w.phaseLabel))];
    const phaseSummary = uniqueLabels.join(' & ') || 'Progress checkpoint';

    // Count how many times this exact phaseSummary appeared earlier to keep titles/descriptions distinct
    const priorSamePhaseCount = milestones.filter((prev) => prev.phaseSummary === phaseSummary).length;
    const stageSuffix = priorSamePhaseCount > 0 ? ` (Stage ${priorSamePhaseCount + 1})` : '';
    const isFinalMonth = m === totalMonths;

    const title = isFinalMonth
      ? `Month ${m} — ${phaseSummary}: ${topic} Capstone`
      : `Month ${m} — ${phaseSummary}${stageSuffix}`;

    let description;
    if (isFinalMonth) {
      description = `Complete Weeks ${startWk}–${endWk} of ${topic} by delivering a ${goalProfile.capstoneFocus} demonstrating ${levelFocus}.`;
    } else if (priorSamePhaseCount === 0) {
      description = `Complete Weeks ${startWk}–${endWk} focusing on ${phaseSummary.toLowerCase()} in ${topic}, verifying progress with a concrete ${domain.artifact}.`;
    } else {
      description = `Deepen ${phaseSummary.toLowerCase()} across Weeks ${startWk}–${endWk} in ${topic} (Stage ${priorSamePhaseCount + 1}), closing gaps and refining ${domain.reviewNoun}.`;
    }

    milestones.push({
      monthNumber: m,
      title: title.substring(0, 295),
      description: description.substring(0, 995),
      phaseSummary,
    });
  }

  return milestones.map(({ monthNumber, title, description }) => ({
    monthNumber,
    title,
    description,
  }));
};

// ── Main generation function ─────────────────────────────────
const generateRoadmap = ({ interestName, skillLevel, targetWeeks, depthAnswers } = {}) => {
  const weeksNum = Number(targetWeeks);
  if (!Number.isInteger(weeksNum) || weeksNum < 1 || weeksNum > 520) {
    throw new RangeError('targetWeeks must be an integer between 1 and 520');
  }

  const topic = typeof interestName === 'string' && interestName.trim()
    ? interestName.trim()
    : 'Selected Topic';

  const rawLevel = normalizeKey(skillLevel);
  const level = PHASE_TEMPLATES[rawLevel] ? rawLevel : 'beginner';
  const phases = PHASE_TEMPLATES[level];

  const answers = depthAnswers && typeof depthAnswers === 'object' && !Array.isArray(depthAnswers)
    ? depthAnswers
    : {};

  const timeBudget = resolveTimeBudget(answers.time);
  const depthProfile = DEPTH_PROFILES[normalizeKey(answers.depth)] || DEPTH_PROFILES['solid working knowledge'];
  const styleProfile = STYLE_PROFILES[normalizeKey(answers.style)] || STYLE_PROFILES['mix of everything'];
  const goalProfile = GOAL_PROFILES[normalizeKey(answers.goal)] || GOAL_PROFILES['build personal projects'];
  const domain = resolveDomain(topic);

  const weekAssignments = allocatePhaseWeeks(phases, weeksNum, depthProfile);
  const totalMonths = Math.max(1, Math.ceil(weeksNum / 4));

  // Track used titles per phase so multi-week phases stay distinct across consecutive weeks
  const phaseCycleCounters = {};

  const weeklyTasks = weekAssignments.map((assignment) => {
    const { weekNumber, phaseKeys, phaseLabel } = assignment;

    // Build per-phase candidate lists so compressed weeks sample evenly across combined phases
    const perPhasePools = phaseKeys.map((pk) =>
      buildPhaseTaskPool({
        phaseKey: pk,
        topic,
        level,
        domain,
        styleProfile,
        depthProfile,
        goalProfile,
      })
    );

    const candidates = [];
    const maxLen = Math.max(...perPhasePools.map((p) => p.length));
    for (let i = 0; i < maxLen; i++) {
      for (const pool of perPhasePools) {
        if (i < pool.length) candidates.push(pool[i]);
      }
    }

    const desiredCount = Math.min(candidates.length, timeBudget.tasksPerWeek);
    const cursorKey = phaseKeys.join('+');
    const startIdx = phaseCycleCounters[cursorKey] || 0;

    const selected = [];
    for (let t = 0; t < desiredCount; t++) {
      const idx = startIdx + t;
      const template = candidates[idx % candidates.length];
      const cyclePass = Math.floor(idx / candidates.length);
      const title = cyclePass > 0
        ? `${template.title} (Focus ${cyclePass + 1})`
        : template.title;

      const rawHours = template.hours * timeBudget.scale * depthProfile.hourMultiplier;
      const estimatedHours = Math.max(0.5, Number(rawHours.toFixed(1)));

      selected.push({
        title: title.substring(0, 295),
        description: template.desc.substring(0, 995),
        estimatedHours,
        taskOrder: t + 1,
      });
    }

    phaseCycleCounters[cursorKey] = startIdx + desiredCount;

    return {
      weekNumber,
      phase: phaseLabel,
      tasks: selected,
    };
  });

  const monthlyMilestones = buildMonthlyMilestones({
    totalMonths,
    targetWeeks: weeksNum,
    weekAssignments,
    topic,
    skillLevel: level,
    domain,
    goalProfile,
  });

  return {
    summary: buildSummary({
      topic,
      skillLevel: level,
      targetWeeks: weeksNum,
      goal: answers.goal,
      depthLabel: depthProfile.label,
      style: answers.style,
    }).substring(0, 490),
    totalWeeks: weeksNum,
    weeklyTasks,
    monthlyMilestones,
  };
};

// ── Weekly message (static, rule-based) ─────────────────────
const generateWeeklyMessage = ({ userName, interests, weekSummaries }) => {
  const firstName    = userName?.split(' ')[0] || 'there';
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
