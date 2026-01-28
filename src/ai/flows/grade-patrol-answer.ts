'use server';
import {ai} from '@/ai/genkit';
import {z} from 'zod';
import type {PatrolSettings} from '@/lib/patrols';

const GradeAnswerInputSchema = z.object({
  studentAnswer: z.string().describe("The student's submitted answer."),
  idealAnswer: z.string().describe("The ideal correct answer for comparison."),
  keywords: z.string().optional().describe("A comma-separated list of keywords to look for."),
  sensitivity: z.enum(['Lenient', 'Standard', 'Strict']).describe('The grading sensitivity.'),
});

const GradeAnswerOutputSchema = z.object({
  isCorrect: z.boolean().describe("Whether the student's answer is considered correct."),
  feedback: z.string().describe("Brief, 1-sentence feedback for the student explaining why the answer was correct or incorrect."),
});

const gradeAnswerPrompt = ai.definePrompt({
    name: 'gradePatrolAnswerPrompt',
    model: 'googleai/gemini-2.5-flash',
    input: { schema: GradeAnswerInputSchema },
    output: { schema: GradeAnswerOutputSchema },
    prompt: `You are an AI grading assistant for a classroom game. Your task is to evaluate a student's short-answer response based on an ideal answer and a set of keywords.

    Grading Sensitivity: {{{sensitivity}}}
    - Lenient: Be forgiving of typos, minor grammatical errors, and incomplete sentences as long as the core concept is present.
    - Standard: Expect a reasonably well-formed answer that includes key concepts. Some minor errors are acceptable.
    - Strict: Expect a precise and well-articulated answer. Penalize for significant errors or vagueness.

    Ideal Answer: "{{{idealAnswer}}}"
    Keywords: {{{keywords}}}
    Student's Answer: "{{{studentAnswer}}}"

    Instructions:
    1.  Compare the "Student's Answer" to the "Ideal Answer".
    2.  Check if the "Student's Answer" contains the essential ideas or keywords. The presence of keywords is a strong indicator, but conceptual understanding is more important.
    3.  Based on the "Grading Sensitivity", determine if the student's answer is correct. If the student answer is blank, it is incorrect.
    4.  Provide very brief, one-sentence, constructive feedback for the student explaining your decision.

    Respond in the specified JSON format.`,
});


export const gradePatrolAnswerFlow = ai.defineFlow(
  {
    name: 'gradePatrolAnswerFlow',
    inputSchema: GradeAnswerInputSchema,
    outputSchema: GradeAnswerOutputSchema,
  },
  async (input) => {
    const { output } = await gradeAnswerPrompt(input);
    if (!output) {
      throw new Error("The AI failed to grade the answer.");
    }
    return output;
  }
);
