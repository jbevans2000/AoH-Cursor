'use server';
import {ai} from '@/ai/genkit';
import {z} from 'zod';
import type {PatrolSettings} from '@/lib/patrols';

// The strict schema that the prompt expects
const GradeAnswerInputSchema = z.object({
  studentAnswer: z.string().describe("The student's submitted answer."),
  idealAnswer: z.string().describe("The ideal correct answer for comparison."),
  keywords: z.string().optional().describe("A comma-separated list of keywords to look for."),
  sensitivity: z.enum(['Lenient', 'Standard', 'Strict', 'Expert']).describe('The grading sensitivity.'),
});

// A more permissive schema to accept the legacy "AI's Judgement" value
const PermissiveGradeAnswerInputSchema = z.object({
  studentAnswer: z.string().describe("The student's submitted answer."),
  idealAnswer: z.string().describe("The ideal correct answer for comparison."),
  keywords: z.string().optional().describe("A comma-separated list of keywords to look for."),
  sensitivity: z.string().describe('The grading sensitivity.'),
});


const GradeAnswerOutputSchema = z.object({
  score: z.number().min(0).max(1).describe("A score from 0.0 to 1.0 indicating the correctness of the answer. 1.0 is fully correct, 0.0 is completely incorrect, and values in between represent partial credit."),
  feedback: z.string().describe("Brief, 1-2 sentence feedback for the student explaining the reasoning for the score (e.g., 'You correctly identified X, but missed Y.')"),
});

const gradeAnswerPrompt = ai.definePrompt({
    name: 'gradePatrolAnswerPrompt',
    model: 'googleai/gemini-2.5-flash',
    input: { schema: GradeAnswerInputSchema }, // Prompt uses the strict schema
    output: { schema: GradeAnswerOutputSchema },
    prompt: `You are an AI grading assistant for a classroom game. Your task is to evaluate a student's short-answer response and provide a score and feedback.

    Grading Sensitivity: {{{sensitivity}}}
    - Lenient: Be forgiving of typos and minor errors. The student should mention some of the key concepts from the ideal answer or keywords to get a good score.
    - Standard: Expect a reasonably well-formed answer that includes key concepts from the ideal answer and the provided keywords.
    - Strict: Expect a precise and well-articulated answer based *only* on the ideal answer and keywords. Penalize for significant errors or vagueness.
    - Expert: Use your own expert knowledge to judge the correctness of the student's answer. The "Ideal Answer" is a guideline, but if the student provides a different but also factually correct answer, you should mark it as correct.

    Ideal Answer: "{{{idealAnswer}}}"
    Keywords: {{{keywords}}}
    Student's Answer: "{{{studentAnswer}}}"

    Instructions:
    1.  Compare the "Student's Answer" to the "Ideal Answer" and "Keywords" based on the sensitivity setting.
    2.  Determine a score between 0.0 (completely incorrect) and 1.0 (perfectly correct). Assign partial credit for answers that are partially correct. A blank answer is always 0.0.
    3.  Provide brief, 1-2 sentence constructive feedback for the student. If the answer is partially correct, the feedback MUST explain what was right and what was missing. For example: "You correctly identified X, but failed to mention Y."

    Respond in the specified JSON format.`,
});


export const gradePatrolAnswerFlow = ai.defineFlow(
  {
    name: 'gradePatrolAnswerFlow',
    inputSchema: PermissiveGradeAnswerInputSchema, // Flow accepts the permissive schema
    outputSchema: GradeAnswerOutputSchema,
  },
  async (input) => {
    // Normalize the input before passing it to the prompt
    const normalizedInput = { ...input };
    if (normalizedInput.sensitivity === "AI's Judgement") {
        normalizedInput.sensitivity = "Expert";
    }
    
    // The prompt call will implicitly validate against its own stricter schema
    const { output } = await gradeAnswerPrompt(normalizedInput);
    if (!output) {
      throw new Error("The AI failed to grade the answer.");
    }
    return output;
  }
);
