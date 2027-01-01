import assert from 'node:assert/strict';
import test from 'node:test';
import {
  JYOTISH_TEMPLATES,
  JYOTISH_TEMPLATE_IDS,
  buildJyotishScriptInstruction,
  getJyotishTemplate,
  hasValidJyotishSource,
  isJyotishTemplateId,
} from './jyotish-templates';

test('jyotish templates: exactly the five roadmap templates, unique ids', () => {
  assert.deepEqual(
    JYOTISH_TEMPLATE_IDS,
    ['grah-bhava-shiksha', 'dainik-panchang', 'tithi-tyohar', 'granth-shlok-vyakhya', 'prashn-uttar-reel']
  );
  assert.equal(JYOTISH_TEMPLATES.length, 5);
  assert.equal(new Set(JYOTISH_TEMPLATES.map((t) => t.id)).size, 5);
});

test('jyotish templates: every template has source requirement, claim boundary and draft status', () => {
  for (const template of JYOTISH_TEMPLATES) {
    assert.ok(template.titleHi.length > 0, template.id);
    assert.ok(template.sourceRequirementHi.length >= 12, template.id);
    assert.ok(template.sourceRequirementEn.length >= 20, template.id);
    assert.ok(template.claimBoundaryHi.length >= 40, template.id);
    assert.ok(template.claimBoundaryEn.length >= 40, template.id);
    assert.ok(template.sectionsHi.length >= 4, template.id);
    assert.ok(template.durationSec.min >= 15 && template.durationSec.max >= template.durationSec.min, template.id);
    assert.ok(template.defaultHashtags.length >= 2, template.id);
    assert.equal(template.approvalStatus, 'draft', template.id);
    assert.equal(getJyotishTemplate(template.id), template);
  }
});

test('jyotish templates: lookup rejects unknown ids', () => {
  assert.equal(getJyotishTemplate('horoscope-2027'), null);
  assert.equal(isJyotishTemplateId('dainik-panchang'), true);
  assert.equal(isJyotishTemplateId('general'), false);
});

test('jyotish source: short or blank citations are invalid', () => {
  assert.equal(hasValidJyotishSource(undefined), false);
  assert.equal(hasValidJyotishSource('   '), false);
  assert.equal(hasValidJyotishSource('पंचांग'), false);
  assert.equal(hasValidJyotishSource('14 जनवरी 2027, वाराणसी पंचांग स्रोत'), true);
});

test('jyotish instruction: embeds template structure, verbatim source, claim boundary and disclaimer', () => {
  const template = getJyotishTemplate('granth-shlok-vyakhya');
  assert.ok(template);
  const source = 'योगवाशिष्ठ, उपशम प्रकरण, सर्ग 3, श्लोक 12 (मूल पाठ साथ संलग्न)';
  const instruction = buildJyotishScriptInstruction({ template, sourceCitation: source, language: 'hi' });

  assert.ok(instruction.includes(template.titleHi));
  assert.ok(instruction.includes(`"${source}"`));
  assert.ok(instruction.includes('1. श्लोक पाठ'));
  assert.ok(instruction.includes('5. आधुनिक संदर्भ (सावधानी सहित)'));
  assert.ok(instruction.includes(template.claimBoundaryHi));
  assert.ok(instruction.includes('नया स्रोत/श्लोक/तिथि/गणना न गढ़ें'));
  assert.ok(instruction.includes('यह सामग्री शैक्षणिक जानकारी है, व्यक्तिगत भविष्यवाणी नहीं।'));
});

test('jyotish instruction: english mode keeps structure but answers in english with english disclaimer', () => {
  const template = getJyotishTemplate('dainik-panchang');
  assert.ok(template);
  const instruction = buildJyotishScriptInstruction({
    template,
    sourceCitation: '14 Jan 2027 Varanasi panchang source edition',
    language: 'en',
  });
  assert.ok(instruction.includes('This content is educational information, not a personal prediction.'));
  assert.ok(instruction.includes(template.claimBoundaryEn));
  assert.ok(!instruction.includes(template.claimBoundaryHi));
});
