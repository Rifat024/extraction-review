import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { EXPECTED_FIELDS } from '@lomi/contracts';
import { AnthropicExtractor } from '../anthropic-extractor';
import { parsePdfText } from '../text';
import { validateExtraction } from '../validate';
import type { ExpectedValuesFile, FieldScore } from './eval.interfaces';
import { scoreValues } from './score';

const FIXTURES_DIR = process.env.FIXTURES_DIR ?? join(__dirname, '../../../../fixtures');

function write(line = ''): void {
  try {
    process.stdout.write(`${line}\n`);
  } catch (err: any) {
    process.stderr.write(`output failed: ${err?.message}\n`);
  }
}

function describe(score: FieldScore): string {
  try {
    const mark = score.correct ? 'PASS' : score.hallucinated ? 'HALLUCINATED' : 'FAIL';
    const actual = score.actual ?? `gap (${score.gapReason ?? 'no reason'})`;
    return `  ${mark.padEnd(12)} ${score.field.padEnd(28)} expected=${score.expected ?? 'gap'}  got=${actual}`;
  } catch (err: any) {
    throw new Error(`score formatting failed: ${err?.message}`);
  }
}

/**
 * Runs the real extraction pipeline (parse, model, evidence validation) on every fixture and
 * scores it against fixtures/expected-values.json. Exits non-zero on any wrong field, so it can
 * gate a prompt or model change. Costs a few cents per run.
 */
async function main(): Promise<void> {
  try {
    const expectedFile: ExpectedValuesFile = JSON.parse(await readFile(join(FIXTURES_DIR, 'expected-values.json'), 'utf8'));
    const extractor = new AnthropicExtractor(process.env.ANTHROPIC_API_KEY, process.env.ANTHROPIC_MODEL || undefined);
    let correct = 0;
    let total = 0;
    let hallucinations = 0;
    let inputTokens = 0;
    let outputTokens = 0;
    let costUsd = 0;
    let model = '';
    for (const [file, expected] of Object.entries(expectedFile)) {
      const text = await parsePdfText(new Uint8Array(await readFile(join(FIXTURES_DIR, file))));
      const fields = EXPECTED_FIELDS[expected.type];
      const started = Date.now();
      const result = await extractor.extract({ documentType: expected.type, fields, documentText: text });
      const scores = scoreValues(validateExtraction(fields, result.fields, text), expected.values);
      model = result.model;
      inputTokens += result.usage.inputTokens;
      outputTokens += result.usage.outputTokens;
      costUsd += result.usage.costUsd ?? 0;
      correct += scores.filter((score) => score.correct).length;
      hallucinations += scores.filter((score) => score.hallucinated).length;
      total += scores.length;
      write(`${file} (${expected.type}, ${Date.now() - started} ms, ${result.usage.inputTokens + result.usage.outputTokens} tokens)`);
      scores.forEach((score) => write(describe(score)));
      write();
    }
    write(`Model: ${model}`);
    write(`Accuracy: ${correct}/${total} fields (${((correct / total) * 100).toFixed(1)}%), hallucinated values: ${hallucinations}`);
    write(`Usage: ${inputTokens} input + ${outputTokens} output tokens, estimated cost USD ${costUsd.toFixed(4)}`);
    process.exitCode = correct === total ? 0 : 1;
  } catch (err: any) {
    process.stderr.write(`eval failed: ${err?.message}\n`);
    process.exitCode = 2;
  }
}

void main();
