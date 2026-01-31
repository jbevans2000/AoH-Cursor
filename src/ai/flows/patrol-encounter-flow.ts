
'use server';
/**
 * @fileOverview AI flows for generating narrative content for patrols.
 */
import { ai } from '@/ai/genkit';
import { z } from 'zod';
import { getAdminDb } from '@/lib/firebaseAdmin'; // Use the Admin SDK
import type { Monster, PatrolQuestion } from '@/lib/patrols';

// --- Gearing Up Flow ---

const GearingUpInputSchema = z.object({
    difficulty: z.string().describe("The patrol location, e.g., Meadows, Badlands, Mountains."),
});

export async function generateGearingUpText(input: z.infer<typeof GearingUpInputSchema>): Promise<string> {
    const prompt = ai.definePrompt({
        name: 'gearingUpPrompt',
        model: 'googleai/gemini-2.5-flash',
        input: { schema: GearingUpInputSchema },
        output: { format: 'text' },
        prompt: `You are a fantasy narrator. Write a short, exciting paragraph (2-3 sentences) about a hero preparing for a patrol in a {{difficulty}} area. The tone should be adventurous and build anticipation. Do not mention the hero by name. Write in the second person ("You...").`,
    });

    const { text } = await prompt(input);
    return text;
}


// --- Encounter Flow ---

const EncounterInputSchema = z.object({
    difficulty: z.enum(['Meadows', 'Badlands', 'Mountains']),
    teacherUid: z.string(),
    guildId: z.string(),
});

const EncounterOutputSchema = z.object({
    monster: z.any(), // Will be validated as Monster type
    question: z.any(), // Will be validated as PatrolQuestion type
    encounterText: z.string(),
});

const EncounterTextPromptInputSchema = z.object({
    monsterName: z.string(),
    monsterDescription: z.string(),
    location: z.string(),
});

const generateEncounterTextPrompt = ai.definePrompt({
    name: 'generateEncounterTextPrompt',
    model: 'googleai/gemini-2.5-flash',
    input: { schema: EncounterTextPromptInputSchema },
    output: { format: 'text' },
    prompt: `You are a dungeon master setting a scene. A hero is on patrol in the {{location}}. They encounter a {{monsterName}}, which is described as: "{{monsterDescription}}".

    Write a short, dramatic paragraph (2-3 sentences) describing the moment the hero spots the monster. Include a simple, non-critical NPC or situation that the monster is threatening, such as a lost merchant, a group of children on a field trip, or a farmer's overturned cart.

    Write in the second person ("You..."). The tone should be urgent and action-oriented.`,
});

export async function getPatrolEncounter(input: z.infer<typeof EncounterInputSchema>): Promise<z.infer<typeof EncounterOutputSchema>> {
    const { difficulty, teacherUid, guildId } = input;
    const adminDb = getAdminDb();
    
    try {
        // 1. Fetch monsters and questions using the Admin SDK
        const monstersQuery = adminDb.collection('monsters').where('difficulty', '==', difficulty);
        const questionsQuery = adminDb.collection(`teachers/${teacherUid}/patrolQuestions`).where('difficulty', '==', difficulty);
        
        const [monstersSnapshot, questionsSnapshot] = await Promise.all([
            monstersQuery.get(),
            questionsQuery.get()
        ]);

        if (monstersSnapshot.empty) {
            throw new Error(`No monsters found for the ${difficulty} difficulty. The Guild Leader must create some first!`);
        }

        const allQuestionsForDifficulty = questionsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as PatrolQuestion));
        
        const guildQuestions = allQuestionsForDifficulty.filter(q => {
            const questionGuildId = q.guildId || 'primary';
            return questionGuildId === guildId;
        });

        if (guildQuestions.length === 0) {
            throw new Error(`No patrol questions found for the ${difficulty} difficulty in your guild. The Guild Leader must create some first!`);
        }

        // 2. Randomly select one of each
        const monsters = monstersSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Monster));
        
        const selectedMonster = monsters[Math.floor(Math.random() * monsters.length)];
        const selectedQuestion = guildQuestions[Math.floor(Math.random() * guildQuestions.length)];

        // 3. Generate encounter text
        const { text: encounterText } = await generateEncounterTextPrompt({
            monsterName: selectedMonster.name,
            monsterDescription: selectedMonster.description,
            location: difficulty,
        });

        return {
            monster: selectedMonster,
            question: selectedQuestion,
            encounterText,
        };
    } catch (error: any) {
        // If we fail, just throw the original error message.
        throw new Error(error.message);
    }
}
