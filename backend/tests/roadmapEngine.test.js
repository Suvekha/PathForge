const test   = require('node:test');
const assert = require('node:assert/strict');

const {
  generateRoadmap,
  generateWeeklyMessage,
  generateCelebration,
} = require('../src/services/roadmapEngine');

const sumHours = (weeklyTasks) =>
  weeklyTasks.reduce(
    (total, wk) => total + wk.tasks.reduce((s, t) => s + t.estimatedHours, 0),
    0
  );

// ── 1. Target durations 1, 2, 3, 4, 8, 12 (and Phase 4 coverage) ──
for (const weeks of [1, 2, 3, 4, 8, 12]) {
  test(`generateRoadmap allocates exact weeks and reaches capstone phase for targetWeeks=${weeks}`, () => {
    const rm = generateRoadmap({
      interestName: 'Python Programming',
      skillLevel: 'beginner',
      targetWeeks: weeks,
      depthAnswers: {
        goal: 'Build personal projects',
        style: 'Hands-on projects',
        depth: 'Solid working knowledge',
        time: '4–7 hours',
      },
    });

    assert.equal(rm.totalWeeks, weeks);
    assert.equal(rm.weeklyTasks.length, weeks);
    assert.deepEqual(
      rm.weeklyTasks.map((w) => w.weekNumber),
      Array.from({ length: weeks }, (_, i) => i + 1)
    );

    for (const wk of rm.weeklyTasks) {
      assert.ok(wk.tasks.length >= 2, `Week ${wk.weekNumber} should have tasks`);
      wk.tasks.forEach((task, idx) => {
        assert.equal(task.taskOrder, idx + 1);
        assert.ok(task.title.length > 0 && task.title.length <= 295);
        assert.ok(task.description.length > 0 && task.description.length <= 995);
        assert.ok(Number.isFinite(task.estimatedHours) && task.estimatedHours >= 0.5);
      });
    }

    // Last week must always include the Phase 4 capstone label ("Mini project" for beginner)
    const lastPhase = rm.weeklyTasks[rm.weeklyTasks.length - 1].phase;
    assert.ok(
      lastPhase.includes('Mini project'),
      `Expected last week phase "${lastPhase}" to include "Mini project"`
    );

    if (weeks >= 4) {
      const uniquePhases = new Set(rm.weeklyTasks.map((w) => w.phase));
      assert.equal(uniquePhases.size, 4, 'All 4 phases must be represented when targetWeeks >= 4');
    }
  });
}

// ── 2. Milestone generation for short & long roadmaps (no repeats >3 months) ──
test('generateRoadmap creates unique, duration-appropriate milestones for short and long roadmaps', () => {
  const shortRm = generateRoadmap({
    interestName: 'SQL',
    skillLevel: 'beginner',
    targetWeeks: 2,
  });
  assert.equal(shortRm.monthlyMilestones.length, 1);
  assert.equal(shortRm.monthlyMilestones[0].monthNumber, 1);
  assert.ok(shortRm.monthlyMilestones[0].title.includes('Capstone'));

  for (const weeks of [12, 16, 24, 52]) {
    const rm = generateRoadmap({
      interestName: 'Machine Learning',
      skillLevel: 'intermediate',
      targetWeeks: weeks,
      depthAnswers: {
        goal: 'Get a job / career change',
        depth: 'Professional-grade mastery',
        time: '8-15 hours',
      },
    });
    const expectedMonths = Math.ceil(weeks / 4);
    assert.equal(rm.monthlyMilestones.length, expectedMonths);

    const titles = rm.monthlyMilestones.map((m) => m.title);
    const descs  = rm.monthlyMilestones.map((m) => m.description);
    assert.equal(new Set(titles).size, expectedMonths, `Duplicate milestone title for ${weeks}w`);
    assert.equal(new Set(descs).size, expectedMonths, `Duplicate milestone description for ${weeks}w`);
    assert.ok(
      rm.monthlyMilestones[expectedMonths - 1].title.includes('Review & polish'),
      'Final month milestone must cover Phase 4 (Review & polish)'
    );
  }
});

// ── 3. Skill levels produce distinct phase structures ───────
test('generateRoadmap adapts phases and task framing per skillLevel', () => {
  const beginner     = generateRoadmap({ interestName: 'React.js', skillLevel: 'beginner', targetWeeks: 8 });
  const intermediate = generateRoadmap({ interestName: 'React.js', skillLevel: 'intermediate', targetWeeks: 8 });
  const advanced     = generateRoadmap({ interestName: 'React.js', skillLevel: 'advanced', targetWeeks: 8 });

  assert.equal(beginner.weeklyTasks[0].phase, 'Foundations');
  assert.equal(intermediate.weeklyTasks[0].phase, 'Knowledge gaps');
  assert.equal(advanced.weeklyTasks[0].phase, 'Deep dive topics');

  assert.notEqual(beginner.summary, intermediate.summary);
  assert.notEqual(intermediate.summary, advanced.summary);
  assert.notEqual(beginner.weeklyTasks[0].tasks[1].description, advanced.weeklyTasks[0].tasks[1].description);
});

// ── 4. depthAnswers: en-dash vs hyphen HOUR_SCALE, style, depth, goal ──
test('generateRoadmap normalizes en-dash and hyphen in time and honors style, depth, and goal', () => {
  const enDash = generateRoadmap({
    interestName: 'Python',
    skillLevel: 'beginner',
    targetWeeks: 4,
    depthAnswers: { time: '1–3 hours' },
  });
  const hyphen = generateRoadmap({
    interestName: 'Python',
    skillLevel: 'beginner',
    targetWeeks: 4,
    depthAnswers: { time: '1-3 hours' },
  });
  assert.deepEqual(enDash, hyphen);

  const lowTime = generateRoadmap({
    interestName: 'Python',
    skillLevel: 'beginner',
    targetWeeks: 4,
    depthAnswers: { time: '1-3 hours', depth: 'Surface-level overview' },
  });
  const highTime = generateRoadmap({
    interestName: 'Python',
    skillLevel: 'beginner',
    targetWeeks: 4,
    depthAnswers: { time: '15+ hours', depth: 'Expert / cutting-edge' },
  });

  assert.ok(sumHours(highTime.weeklyTasks) > sumHours(lowTime.weeklyTasks) * 2);
  assert.ok(lowTime.weeklyTasks[0].tasks.length < highTime.weeklyTasks[0].tasks.length);

  const videoLearner = generateRoadmap({
    interestName: 'Docker',
    skillLevel: 'beginner',
    targetWeeks: 4,
    depthAnswers: { style: 'Videos & tutorials', goal: 'Academic / research' },
  });
  const bookLearner = generateRoadmap({
    interestName: 'Docker',
    skillLevel: 'beginner',
    targetWeeks: 4,
    depthAnswers: { style: 'Books & documentation', goal: 'Get a job / career change' },
  });

  assert.ok(videoLearner.weeklyTasks[0].tasks.some((t) => t.title.toLowerCase().includes('tutorial')));
  assert.ok(bookLearner.weeklyTasks[0].tasks.some((t) => t.title.toLowerCase().includes('docs')));
  assert.notEqual(videoLearner.monthlyMilestones[0].description, bookLearner.monthlyMilestones[0].description);
});

// ── 5. Topic & domain relevance ─────────────────────────────
test('generateRoadmap adapts tasks meaningfully to different learning interests', () => {
  const ml = generateRoadmap({ interestName: 'Machine Learning', skillLevel: 'intermediate', targetWeeks: 6 });
  const cooking = generateRoadmap({ interestName: 'French Cooking', skillLevel: 'beginner', targetWeeks: 6 });

  const mlTitles = ml.weeklyTasks.flatMap((w) => w.tasks.map((t) => t.title)).join(' ');
  const cookTitles = cooking.weeklyTasks.flatMap((w) => w.tasks.map((t) => t.title)).join(' ');

  assert.ok(mlTitles.includes('Machine Learning'));
  assert.ok(mlTitles.includes('experiment or dataset pipeline'));
  assert.ok(cookTitles.includes('French Cooking'));
  assert.ok(cookTitles.includes('practice piece or showcase dish'));
  assert.notEqual(mlTitles, cookTitles);
});

// ── 6. Empty or invalid inputs ──────────────────────────────
test('generateRoadmap handles empty/unknown optional inputs safely and rejects invalid targetWeeks', () => {
  const safeFallback = generateRoadmap({
    interestName: '   ',
    skillLevel: 'unknown-level',
    targetWeeks: 4,
    depthAnswers: null,
  });
  assert.equal(safeFallback.totalWeeks, 4);
  assert.equal(safeFallback.weeklyTasks.length, 4);
  assert.ok(safeFallback.summary.includes('Selected Topic'));

  assert.throws(() => generateRoadmap({ interestName: 'Python', targetWeeks: 0 }), RangeError);
  assert.throws(() => generateRoadmap({ interestName: 'Python', targetWeeks: -2 }), RangeError);
  assert.throws(() => generateRoadmap({ interestName: 'Python', targetWeeks: 521 }), RangeError);
  assert.throws(() => generateRoadmap({ interestName: 'Python', targetWeeks: 'abc' }), RangeError);
  assert.throws(() => generateRoadmap({}), RangeError);
});

// ── 7. Existing helper exports preserved ────────────────────
test('generateWeeklyMessage and generateCelebration preserve behavior', () => {
  const msg = generateWeeklyMessage({
    userName: 'Arjun Sharma',
    interests: ['Python', 'SQL'],
    weekSummaries: [{ pendingTasks: 2, doneTasks: 1 }],
  });
  assert.ok(msg.includes('Arjun'));

  const cel = generateCelebration({
    userName: 'Arjun',
    taskTitle: 'Build API',
    streak: 3,
    isMilestone: false,
  });
  assert.ok(cel.includes('Build API'));
});
