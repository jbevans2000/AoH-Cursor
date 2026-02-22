
'use server';
/**
 * @fileOverview AI flows for generating narrative content for patrols.
 */
import { ai } from '@/ai/genkit';
import { z } from 'zod';
import { getAdminDb, FIREBASE_ADMIN_CREDS_MISSING } from '@/lib/firebaseAdmin';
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

const PATROL_UNAVAILABLE_MSG = 'Patrols are temporarily unavailable. Please try again later or ask your Guild Leader to set up server credentials.';

export async function getPatrolEncounter(input: z.infer<typeof EncounterInputSchema>): Promise<z.infer<typeof EncounterOutputSchema>> {
    const { difficulty, teacherUid } = input;
    let adminDb;
    try {
        adminDb = getAdminDb();
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        if (message.includes(FIREBASE_ADMIN_CREDS_MISSING)) {
            throw new Error(PATROL_UNAVAILABLE_MSG);
        }
        throw err;
    }

    try {
        // 1. Fetch monsters
        const monstersQuery = adminDb.collection('monsters').where('difficulty', '==', difficulty);
        const monstersSnapshot = await monstersQuery.get();

        if (monstersSnapshot.empty) {
            throw new Error(`No monsters found for the ${difficulty} difficulty. The Guild Leader must create some first!`);
        }

        // 2. Fetch active patrol sections for the given difficulty
        const sectionsQuery = adminDb.collection(`teachers/${teacherUid}/patrolSections`)
            .where('difficulty', '==', difficulty)
            .where('isActive', '==', true);
        const sectionsSnapshot = await sectionsQuery.get();

        if (sectionsSnapshot.empty) {
            throw new Error(`No active patrol sections found for the ${difficulty} difficulty. The Guild Leader must create and activate some first!`);
        }
        
        const activeSectionIds = sectionsSnapshot.docs.map(doc => doc.id);

        // 3. Fetch questions from those active sections
        // Note: Firestore 'in' queries are limited to 30 items. This should be sufficient.
        const questionsQuery = adminDb.collection(`teachers/${teacherUid}/patrolQuestions`)
            .where('sectionId', 'in', activeSectionIds);
        const questionsSnapshot = await questionsQuery.get();
        
        if (questionsSnapshot.empty) {
            throw new Error(`No patrol questions found in the active sections for ${difficulty}. The Guild Leader must add some first!`);
        }
        
        // 4. Randomly select one of each
        const monsters = monstersSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Monster));
        const allQuestions = questionsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as PatrolQuestion));
        
        const selectedMonster = monsters[Math.floor(Math.random() * monsters.length)];
        const selectedQuestion = allQuestions[Math.floor(Math.random() * allQuestions.length)];

        // 5. Generate encounter text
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
