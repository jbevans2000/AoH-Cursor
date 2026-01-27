'use server';
/**
 * @fileOverview An AI flow for generating open-ended patrol questions.
 */
import { ai } from '@/ai/genkit';
import { z } from 'zod';

const PatrolQuestionGeneratorInputSchema = z.object({
  gradeLevel: z.string().describe('The grade level for the question, e.g., "5th Grade".'),
  subject: z.string().describe('The subject or topic for the question.'),
  sensitivity: z.enum(['Lenient', 'Standard', 'Strict']).describe('The desired grading sensitivity.'),
  numQuestions: z.number().min(1).max(5).describe('The number of questions to generate.'),
  difficulty: z.enum(['Meadows', 'Badlands', 'Mountains']).describe('The difficulty setting for the question. Meadows is easy, Badlands is medium, Mountains is hard.'),
});

const GeneratedQuestionSchema = z.object({
    text: z.string().describe('The short-answer question to be posed to the student.'),
    idealAnswer: z.string().describe('A concise, ideal answer that the AI will use as a key for grading.'),
    keywords: z.string().describe('A comma-separated list of 3-5 essential keywords the AI should look for in a student\'s answer.'),
});

const PatrolQuestionGeneratorOutputSchema = z.array(GeneratedQuestionSchema);


const patrolQuestionPrompt = ai.definePrompt({
    name: 'patrolQuestionPrompt',
    model: 'googleai/gemini-2.5-flash',
    input: { schema: PatrolQuestionGeneratorInputSchema },
    output: { schema: PatrolQuestionGeneratorOutputSchema },
    prompt: `You are an expert curriculum designer. Your task is to create a set of simple, short-answer questions suitable for a classroom game.

Generate {{{numQuestions}}} unique, grade-appropriate questions about the following subject:
Subject: {{{subject}}}
Grade Level: {{{gradeLevel}}}
Difficulty: {{{difficulty}}}

For each question:
- The question should be straightforward and require a 1-2 sentence answer, or even a single word (like a vocabulary definition). Do NOT add any fantasy flavor or narrative context.
- Provide a concise, ideal answer. This answer will be used by another AI to grade the student's response.
- Provide a comma-separated list of 3-5 essential keywords from the ideal answer. This will also be used for grading.
- The difficulty of the question and answer should be appropriate for the specified grade level AND the {{{difficulty}}} setting. "Meadows" should be easy, "Badlands" should be medium, and "Mountains" should be hard.
- The grading sensitivity is set to '{{{sensitivity}}}'. Adjust the complexity of your ideal answer and keywords accordingly. 'Lenient' allows for simpler answers, while 'Strict' expects more precision.

Provide a response in the specified JSON format.
`,
});

const generatePatrolQuestionsFlow = ai.defineFlow(
  {
    name: 'generatePatrolQuestionsFlow',
    inputSchema: PatrolQuestionGeneratorInputSchema,
    outputSchema: PatrolQuestionGeneratorOutputSchema,
  },
  async (input) => {
    const { output } = await patrolQuestionPrompt(input);
    if (!output || output.length === 0) {
        throw new Error("The AI failed to generate valid questions.");
    }
    return output;
  }
);

// Export a wrapper function to be called from the client
export async function generatePatrolQuestions(input: z.infer<typeof PatrolQuestionGeneratorInputSchema>): Promise<z.infer<typeof PatrolQuestionGeneratorOutputSchema>> {
    return generatePatrolQuestionsFlow(input);
}
