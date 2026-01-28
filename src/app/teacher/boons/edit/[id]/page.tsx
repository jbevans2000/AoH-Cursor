
'use client';

import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db, auth, app } from '@/lib/firebase';
import type { Boon, BoonEffect } from '@/lib/boons';
import type { Guild } from '@/lib/data';
import { useGuild } from '@/context/GuildContext';

import { TeacherHeader } from '@/components/teacher/teacher-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { ArrowLeft, Save, Loader2, Upload, Star } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { updateBoon as saveBoonChanges } from '@/ai/flows/manage-boons';
import { v4 as uuidv4 } from 'uuid';
import Image from 'next/image';
import { Switch } from '@/components/ui/switch';
import { Separator } from '@/components/ui/separator';
import { Checkbox } from '@/components/ui/checkbox';

export default function EditBoonPage() {
    const router = useRouter();
    const params = useParams();
    const boonId = params.id as string;
    const { toast } = useToast();

    const [teacher, setTeacher] = useState<User | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);

    // Boon State
    const [boon, setBoon] = useState<Partial<Boon> | null>(null);

    // Upload State
    const [isUploading, setIsUploading] = useState(false);
    
    const { guilds } = useGuild();

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, (user) => {
            if (user) {
                setTeacher(user);
            } else {
                router.push('/teacher/login');
            }
        });
        return () => unsubscribe();
    }, [router]);
    
    useEffect(() => {
        if (!teacher || !boonId) return;

        const fetchBoon = async () => {
            setIsLoading(true);
            try {
                const boonRef = doc(db, 'teachers', teacher.uid, 'boons', boonId);
                const docSnap = await getDoc(boonRef);
                if (docSnap.exists()) {
                    setBoon({ id: docSnap.id, ...docSnap.data() } as Boon);
                } else {
                    toast({ variant: 'destructive', title: 'Not Found', description: 'This Reward does not exist.' });
                    router.push('/teacher/boons');
                }
            } catch (error) {
                console.error("Error fetching boon:", error);
                toast({ variant: 'destructive', title: 'Error', description: 'Failed to load Reward data.' });
            } finally {
                setIsLoading(false);
            }
        };
        fetchBoon();
    }, [teacher, boonId, router, toast]);

    const handleFileUpload = async (file: File | null, path: string) => {
        if (!file || !teacher) return null;
        setIsUploading(true);
        try {
            const storage = getStorage(app);
            const fileId = uuidv4();
            const storageRef = ref(storage, `${path}/${teacher.uid}/${fileId}`);
            await uploadBytes(storageRef, file);
            const downloadUrl = await getDownloadURL(storageRef);
            return downloadUrl;
        } catch (error) {
            console.error(`Error uploading file to ${path}:`, error);
            toast({ variant: 'destructive', title: 'Upload Failed' });
            return null;
        } finally {
            setIsUploading(false);
        }
    };
    
    const handleBoonChange = (field: keyof Boon, value: any) => {
        setBoon(prev => prev ? { ...prev, [field]: value } : null);
    };

    const handleEffectChange = (field: keyof BoonEffect, value: any) => {
        setBoon(prev => prev ? { ...prev, effect: { ...prev.effect, [field]: value }} : null);
    };

    const handleGuildVisibilityChange = (guildId: string, checked: boolean) => {
        const currentHidden = boon?.hiddenFromGuilds || [];
        const newHidden = checked 
            ? [...currentHidden, guildId]
            : currentHidden.filter(id => id !== guildId);
        handleBoonChange('hiddenFromGuilds', newHidden);
    };


    const handleSave = async () => {
        if (!teacher || !boon?.id) return;
        if (!boon.name || boon.cost === undefined || boon.cost < 0 || !boon.imageUrl || !boon.description) {
            toast({ variant: 'destructive', title: 'Missing Fields', description: 'Please fill out all required fields.' });
            return;
        }

        const minGoldBonus = boon.effect?.goldBonusMinPercent;
        const maxGoldBonus = boon.effect?.goldBonusMaxPercent;
        if ((minGoldBonus !== undefined && maxGoldBonus === undefined) || (minGoldBonus === undefined && maxGoldBonus !== undefined)) {
            toast({
                variant: 'destructive',
                title: 'Incomplete Gold Bonus',
                description: 'To set a random gold bonus, you must provide both a minimum and maximum percentage.',
            });
            return;
        }

        setIsSaving(true);
        try {
            const isConsumable = boon.isConsumable ?? false;
            
            const effectToSave = isConsumable
                ? { type: 'CONSUMABLE' as const, ...(boon.effect || {}) }
                : { type: 'REAL_WORLD_PERK' as const, value: boon.description };

            const boonToSave = {
                ...boon,
                levelRequirement: Number(boon.levelRequirement) || 1,
                effect: effectToSave,
                isConsumable: isConsumable,
                hiddenFromGuilds: boon.isVisibleToAll ? [] : boon.hiddenFromGuilds,
            };

            const result = await saveBoonChanges(teacher.uid, boonToSave as Boon);
            if (result.success) {
                toast({ title: 'Reward Updated!', description: `${boon.name} has been updated.` });
                router.push('/teacher/boons');
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            console.error("Error updating boon: ", error);
            toast({ variant: "destructive", title: "Save Failed", description: error.message });
        } finally {
            setIsSaving(false);
        }
    };

    if (isLoading) {
        return (
            <div className="flex min-h-screen w-full flex-col bg-muted/40">
                <TeacherHeader />
                <main className="flex-1 p-4 md:p-6 lg:p-8">
                     <div className="max-w-2xl mx-auto space-y-6">
                        <Skeleton className="h-10 w-48" />
                        <Skeleton className="h-96 w-full" />
                    </div>
                </main>
            </div>
        )
    }
    
    if (!boon) return null; // Or a not found component

    return (
        <div 
            className="flex min-h-screen w-full flex-col bg-cover bg-center"
            style={{ backgroundImage: `url('https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/boon-icons%2Fenvato-labs-ai-82960861-9a1e-4e31-9309-085a9b998ca6.jpg?alt=media&token=a15a8c71-faaa-4a38-bc17-b68dc83fba50')` }}
        >
            <TeacherHeader />
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                <div className="max-w-2xl mx-auto space-y-6">
                    <Button variant="outline" onClick={() => router.push('/teacher/boons')}>
                        <ArrowLeft className="mr-2 h-4 w-4" /> Back to All Rewards
                    </Button>

                    <Card className="bg-card/90 backdrop-blur-sm">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2"><Star className="text-yellow-400"/> Edit Reward</CardTitle>
                            <CardDescription>Make changes to this Reward. Your changes will be reflected in the store.</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="space-y-2">
                                <Label htmlFor="name">Reward Name</Label>
                                <Input id="name" value={boon.name || ''} onChange={(e) => handleBoonChange('name', e.target.value)} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="description">Description</Label>
                                <Textarea id="description" value={boon.description || ''} onChange={(e) => handleBoonChange('description', e.target.value)} placeholder="e.g., The student may chew gum in class for one day." />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label htmlFor="cost">Cost (in Gold)</Label>
                                    <Input id="cost" type="number" value={boon.cost ?? ''} onChange={(e) => handleBoonChange('cost', Number(e.target.value))} />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="levelRequirement">Minimum Level Required</Label>
                                    <Input id="levelRequirement" type="number" value={boon.levelRequirement ?? ''} onChange={(e) => handleBoonChange('levelRequirement', Number(e.target.value))} placeholder="1" />
                                </div>
                            </div>

                            <Separator />

                            <div className="space-y-4 pt-4">
                                <div className="flex items-center space-x-2">
                                    <Switch id="is-consumable" checked={boon.isConsumable} onCheckedChange={(checked) => handleBoonChange('isConsumable', checked)} />
                                    <Label htmlFor="is-consumable" className="text-lg font-semibold">Is this a Consumable Item?</Label>
                                </div>
                                {boon.isConsumable && (
                                    <Card className="p-4 bg-secondary/50 animate-in fade-in-50">
                                        <CardHeader><CardTitle>Consumable Effects</CardTitle></CardHeader>
                                        <CardContent className="space-y-4">
                                            <div className="grid grid-cols-2 gap-4">
                                                <div className="space-y-2">
                                                    <Label htmlFor="hp-percent">HP to Restore (%)</Label>
                                                    <Input id="hp-percent" type="number" placeholder="e.g., 25" value={boon.effect?.hpPercent || ''} onChange={e => handleEffectChange('hpPercent', e.target.value === '' ? undefined : Number(e.target.value))} />
                                                </div>
                                                <div className="space-y-2">
                                                    <Label htmlFor="mp-percent">MP to Restore (%)</Label>
                                                    <Input id="mp-percent" type="number" placeholder="e.g., 50" value={boon.effect?.mpPercent || ''} onChange={e => handleEffectChange('mpPercent', e.target.value === '' ? undefined : Number(e.target.value))} />
                                                </div>
                                            </div>
                                            <div className="space-y-2">
                                                <Label htmlFor="xp-grant">XP to Grant (flat amount)</Label>
                                                <Input id="xp-grant" type="number" placeholder="e.g., 100" value={boon.effect?.xp || ''} onChange={e => handleEffectChange('xp', e.target.value === '' ? undefined : Number(e.target.value))} />
                                            </div>
                                             <div className="grid grid-cols-2 gap-4">
                                                <div className="space-y-2">
                                                    <Label htmlFor="gold-min">Min Gold Bonus (%)</Label>
                                                    <Input id="gold-min" type="number" placeholder="e.g., 10" value={boon.effect?.goldBonusMinPercent || ''} onChange={e => handleEffectChange('goldBonusMinPercent', e.target.value === '' ? undefined : Number(e.target.value))} />
                                                </div>
                                                 <div className="space-y-2">
                                                    <Label htmlFor="gold-max">Max Gold Bonus (%)</Label>
                                                    <Input id="gold-max" type="number" placeholder="e.g., 300" value={boon.effect?.goldBonusMaxPercent || ''} onChange={e => handleEffectChange('goldBonusMaxPercent', e.target.value === '' ? undefined : Number(e.target.value))} />
                                                </div>
                                            </div>
                                            <div className="grid grid-cols-2 gap-4">
                                                <div className="space-y-2">
                                                    <Label htmlFor="patrol-damage-bonus">Patrol Damage Bonus</Label>
                                                    <Input id="patrol-damage-bonus" type="number" placeholder="e.g., 5" value={boon.effect?.patrolDamageBonus || ''} onChange={e => handleEffectChange('patrolDamageBonus', e.target.value === '' ? undefined : Number(e.target.value))} />
                                                </div>
                                                <div className="space-y-2">
                                                    <Label htmlFor="patrol-defense-bonus">Patrol Defense Bonus</Label>
                                                    <Input id="patrol-defense-bonus" type="number" placeholder="e.g., 3" value={boon.effect?.patrolDefenseBonus || ''} onChange={e => handleEffectChange('patrolDefenseBonus', e.target.value === '' ? undefined : Number(e.target.value))} />
                                                </div>
                                            </div>
                                            <div className="flex items-center space-x-2 pt-2">
                                                <Switch id="remove-shadow-mark" checked={boon.effect?.removesShadowMark} onCheckedChange={checked => handleEffectChange('removesShadowMark', checked)} />
                                                <Label htmlFor="remove-shadow-mark">Removes one Shadow Mark</Label>
                                            </div>
                                            <div className="flex items-center space-x-2">
                                                <Switch id="reset-duel-count" checked={boon.effect?.resetsDuelCount} onCheckedChange={checked => handleEffectChange('resetsDuelCount', checked)} />
                                                <Label htmlFor="reset-duel-count">Resets Daily Duel Count</Label>
                                            </div>
                                            <div className="flex items-center space-x-2">
                                                <Switch id="reset-daily-training" checked={boon.effect?.resetsDailyTraining} onCheckedChange={checked => handleEffectChange('resetsDailyTraining', checked)} />
                                                <Label htmlFor="reset-daily-training">Resets Daily Training</Label>
                                            </div>
                                            <div className="flex items-center space-x-2">
                                                <Switch id="reset-wheel-spins" checked={boon.effect?.resetsWheelSpins} onCheckedChange={checked => handleEffectChange('resetsWheelSpins', checked)} />
                                                <Label htmlFor="reset-wheel-spins">Resets Fortune's Wheel Spins</Label>
                                            </div>
                                        </CardContent>
                                    </Card>
                                )}
                            </div>
                            
                            <Separator />

                             <div className="space-y-4 pt-4">
                                <h3 className="text-lg font-semibold">Visibility</h3>
                                <div className="flex items-center space-x-2">
                                    <Switch id="visible-to-all" checked={boon.isVisibleToAll} onCheckedChange={(checked) => handleBoonChange('isVisibleToAll', checked)} />
                                    <Label htmlFor="visible-to-all">Visible to All Guilds</Label>
                                </div>
                                {!(boon.isVisibleToAll ?? true) && (
                                    <div className="p-4 border rounded-lg bg-secondary/50 animate-in fade-in-50">
                                        <Label>Hide from these guilds:</Label>
                                        <div className="grid grid-cols-2 gap-2 mt-2">
                                            {guilds.filter(g => !g.isPrimary).map(guild => (
                                                <div key={guild.id} className="flex items-center space-x-2">
                                                    <Checkbox
                                                        id={`guild-hide-${guild.id}`}
                                                        checked={boon.hiddenFromGuilds?.includes(guild.id)}
                                                        onCheckedChange={(checked) => handleGuildVisibilityChange(guild.id, !!checked)}
                                                    />
                                                    <Label htmlFor={`guild-hide-${guild.id}`}>{guild.name}</Label>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                            
                            <div className="space-y-2">
                                <Label>Reward Image</Label>
                                <div className="p-4 border rounded-md space-y-2">
                                    <Input type="file" accept="image/*" onChange={async e => {
                                        const file = e.target.files?.[0];
                                        const url = await handleFileUpload(file || null, 'boon-icons');
                                        if (url) handleBoonChange('imageUrl', url);
                                    }} disabled={isUploading} />
                                    {isUploading && <Loader2 className="h-4 w-4 animate-spin"/>}
                                    {boon.imageUrl && <Image src={boon.imageUrl} alt="Boon preview" width={100} height={100} className="rounded-md border"/>}
                                </div>
                            </div>
                            
                            <div className="flex items-center space-x-2 p-4 border rounded-md">
                                <Switch id="requires-approval" checked={boon.requiresApproval} onCheckedChange={(checked) => handleBoonChange('requiresApproval', checked)} />
                                <Label htmlFor="requires-approval">Require Approval?</Label>
                            </div>

                             <div className="flex items-center space-x-2 p-4 border rounded-md">
                                <Switch id="allow-student-instructions" checked={boon.allowStudentInstructions} onCheckedChange={(checked) => handleBoonChange('allowStudentInstructions', checked)} />
                                <Label htmlFor="allow-student-instructions">Allow Student Instructions?</Label>
                            </div>
                            
                            <div className="space-y-2">
                                <Label htmlFor="student-message">Student Message (Optional)</Label>
                                <Textarea id="student-message" value={boon.studentMessage || ''} onChange={(e) => handleBoonChange('studentMessage', e.target.value)} placeholder="A message shown to the student when they use this item." />
                            </div>

                             <div className="flex justify-end">
                                <Button onClick={handleSave} disabled={isSaving}>
                                    {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Save className="mr-2 h-4 w-4" />}
                                    Save Changes
                                </Button>
                            </div>

                        </CardContent>
                    </Card>
                </div>
            </main>
        </div>
    );
}
