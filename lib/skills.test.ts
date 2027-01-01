import test from 'node:test';
import assert from 'node:assert/strict';
import { JYOTISH_TEMPLATES } from './jyotish-templates';
import {
  BUILTIN_SKILLS,
  getJyotishSkillIdForTemplate,
  getSkillById,
  isJyotishSkill,
  matchSkillsBySlashQuery,
  parseSceneCards,
} from './skills';

test('skills: paid/GPU skills stay disabled by default', () => {
  const video = getSkillById('video_gen');
  const voice = getSkillById('voice_clone');
  assert.equal(video.enabled, false);
  assert.equal(voice.enabled, false);
  assert.equal(voice.requiresConsent, true);
  assert.ok(BUILTIN_SKILLS.length >= 8);
});

test('skills: matches slash commands accurately', () => {
  assert.equal(matchSkillsBySlashQuery('hello').length, 0);
  assert.equal(matchSkillsBySlashQuery('/').length, BUILTIN_SKILLS.length);
  const scriptMatches = matchSkillsBySlashQuery('/scr');
  assert.ok(scriptMatches.some((s) => s.id === 'script'));
  const extractMatches = matchSkillsBySlashQuery('/ext');
  assert.ok(extractMatches.some((s) => s.id === 'extract'));
});

test('skills: every jyotish template has an enabled jyotish-first skill', () => {
  const jyotishSkills = BUILTIN_SKILLS.filter(isJyotishSkill);
  assert.equal(jyotishSkills.length, JYOTISH_TEMPLATES.length);

  // Jyotish skills सूची में सबसे पहले (studio ज्योतिष-प्रथम है)।
  assert.deepEqual(
    BUILTIN_SKILLS.slice(0, JYOTISH_TEMPLATES.length).map((s) => s.id),
    jyotishSkills.map((s) => s.id)
  );

  for (const template of JYOTISH_TEMPLATES) {
    const skill = getSkillById(getJyotishSkillIdForTemplate(template.id));
    assert.equal(skill.jyotishTemplateId, template.id);
    assert.equal(skill.category, 'jyotish');
    assert.equal(skill.enabled, true);
    assert.equal(skill.requiresShastriyaSource, true);
    assert.equal(skill.endpoint, '/api/ai/assist');
    assert.ok(skill.slash.startsWith('/jyotish'));
    // slash query से वह skill मिलनी चाहिए
    assert.ok(matchSkillsBySlashQuery(skill.slash).some((s) => s.id === skill.id), skill.slash);
  }

  assert.equal(new Set(BUILTIN_SKILLS.map((s) => s.slash)).size, BUILTIN_SKILLS.length);
  assert.equal(new Set(BUILTIN_SKILLS.map((s) => s.id)).size, BUILTIN_SKILLS.length);
});

test('skills: parses Hindi and English scene cards from AI script text', () => {
  const sample = `**सीन 1: शुरुआत**
एक चमकदार सुबह में क्रिएटर लैपटॉप खोलता है।

**सीन 2: समाधान**
AI कुछ ही सेकंड में साफ़ स्क्रिप्ट और सबटाइटल तैयार करता है।`;

  const cards = parseSceneCards(sample);
  assert.equal(cards.length, 2);
  assert.equal(cards[0].index, 1);
  assert.equal(cards[0].title, 'शुरुआत');
  assert.match(cards[1].content, /स्क्रिप्ट/);

  assert.deepEqual(parseSceneCards('यह सामान्य पैराग्राफ़ है।'), []);
});
