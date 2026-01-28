
'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { AdminHeader } from '@/components/admin/admin-header';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Dna, Save, Loader2 } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { getPatrolPowerSettings, updatePatrolPowerSettings } from '@/ai/flows/manage-patrol-powers';
import type { ClassPatrolPowers, PatrolPower, PatrolPowerType } from '@/lib/patrol-powers';

const powerTypes: PatrolPowerType[] = ['heal', 'attack_buff', 'defense_buff', 'damage', 'shield'];
const tiers: (1 | 2 | 3 | 4)[] = [1, 2, 3, 4];
const classes: ('Guardian' | 'Healer' | 'Mage')[] = ['Guardian', 'Healer', 'Mage'];

export default function PatrolPowersAdminPage() {
    const router = useRouter();
    const { toast } = useToast();
    const [user, setUser] = useState<User | null>(null);
    const [settings, setSettings] = useState<ClassPatrolPowers | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
            } else {
                router.push('/teacher/login');
            }
        });
        return () => unsubscribe();
    }, [router]);

    useEffect(() => {
        if (!user) return;
        getPatrolPowerSettings().then(data => {
            setSettings(data);
            setIsLoading(false);
        });
    }, [user]);

    const handlePowerChange = (
        charClass: 'Guardian' | 'Healer' | 'Mage',
        powerType: PatrolPowerType,
        tierIndex: number,
        field: keyof PatrolPower,
        value: any
    ) => {
        if (!settings) return;
        const newSettings = { ...settings };
        (newSettings[charClass][powerType][tierIndex] as any)[field] = value;
        setSettings(newSettings);
    };
    
    const handleSave = async () => {
        if (!settings) return;
        setIsSaving(true);
        try {
            const result = await updatePatrolPowerSettings(settings);
            if (result.success) {
                toast({ title: 'Success', description: 'Patrol power settings have been updated.' });
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
             toast({ variant: 'destructive', title: 'Save Failed', description: error.message });
        } finally {
            setIsSaving(false);
        }
    }

    if (isLoading || !settings) {
        return (
            <div className="flex min-h-screen w-full flex-col bg-muted/40">
                <AdminHeader />
                <main className="flex-1 p-4 md:p-6 lg:p-8"><Loader2 className="mx-auto h-12 w-12 animate-spin" /></main>
            </div>
        )
    }

    return (
        <div className="flex min-h-screen w-full flex-col bg-muted/40">
            <AdminHeader />
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                <div className="max-w-6xl mx-auto space-y-6">
                    <div className="flex justify-between items-center">
                        <Button variant="outline" onClick={() => router.push('/admin/tools')}>
                            <ArrowLeft className="mr-2 h-4 w-4" /> Back to Admin Tools
                        </Button>
                        <Button onClick={handleSave} disabled={isSaving}>
                            {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Save className="mr-2 h-4 w-4" />}
                            Save All Changes
                        </Button>
                    </div>
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2"><Dna /> Patrol Power Management</CardTitle>
                            <CardDescription>Fine-tune the MP costs and effects for all patrol powers. Changes are universal.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <Tabs defaultValue="Guardian">
                                <TabsList className="grid w-full grid-cols-3">
                                    <TabsTrigger value="Guardian">Guardian</TabsTrigger>
                                    <TabsTrigger value="Healer">Healer</TabsTrigger>
                                    <TabsTrigger value="Mage">Mage</TabsTrigger>
                                </TabsList>
                                {classes.map(charClass => (
                                    <TabsContent key={charClass} value={charClass}>
                                        <Accordion type="multiple" className="w-full">
                                            {powerTypes.map(powerType => (
                                                <AccordionItem key={powerType} value={powerType}>
                                                    <AccordionTrigger className="capitalize text-lg">{powerType.replace('_', ' ')}</AccordionTrigger>
                                                    <AccordionContent className="p-2 space-y-4">
                                                        {tiers.map((tier, index) => {
                                                            const power = settings[charClass][powerType][index];
                                                            return (
                                                                <Card key={`${charClass}-${powerType}-${tier}`} className="p-4 bg-secondary/30">
                                                                    <p className="font-bold">{power.name}</p>
                                                                    <p className="text-xs text-muted-foreground mb-2">{power.description}</p>
                                                                    <div className="grid grid-cols-2 gap-4">
                                                                        <div className="space-y-1">
                                                                            <Label htmlFor={`${power.name}-mp`}>MP Cost</Label>
                                                                            <Input id={`${power.name}-mp`} type="number" value={power.mpCost} onChange={(e) => handlePowerChange(charClass, powerType, index, 'mpCost', Number(e.target.value))} />
                                                                        </div>
                                                                        {powerType === 'heal' && (
                                                                            <div className="space-y-1">
                                                                                <Label htmlFor={`${power.name}-heal`}>Heal Amount</Label>
                                                                                <Input id={`${power.name}-heal`} type="number" value={power.healAmount || ''} onChange={(e) => handlePowerChange(charClass, powerType, index, 'healAmount', Number(e.target.value))} />
                                                                            </div>
                                                                        )}
                                                                         {powerType === 'attack_buff' && (
                                                                            <div className="space-y-1">
                                                                                <Label htmlFor={`${power.name}-attack`}>Damage Buff</Label>
                                                                                <Input id={`${power.name}-attack`} type="number" value={power.buffAmount || ''} onChange={(e) => handlePowerChange(charClass, powerType, index, 'buffAmount', Number(e.target.value))} />
                                                                            </div>
                                                                        )}
                                                                        {powerType === 'defense_buff' && (
                                                                            <div className="space-y-1">
                                                                                <Label htmlFor={`${power.name}-defense`}>Defense Buff</Label>
                                                                                <Input id={`${power.name}-defense`} type="number" value={power.buffAmount || ''} onChange={(e) => handlePowerChange(charClass, powerType, index, 'buffAmount', Number(e.target.value))} />
                                                                            </div>
                                                                        )}
                                                                         {powerType === 'damage' && (
                                                                            <div className="space-y-1">
                                                                                <Label htmlFor={`${power.name}-damage`}>Damage Amount</Label>
                                                                                <Input id={`${power.name}-damage`} type="number" value={power.damageAmount || ''} onChange={(e) => handlePowerChange(charClass, powerType, index, 'damageAmount', Number(e.target.value))} />
                                                                            </div>
                                                                        )}
                                                                        {powerType === 'shield' && (
                                                                            <div className="space-y-1">
                                                                                <Label htmlFor={`${power.name}-shield`}>Shield Amount</Label>
                                                                                <Input id={`${power.name}-shield`} type="number" value={power.shieldAmount || ''} onChange={(e) => handlePowerChange(charClass, powerType, index, 'shieldAmount', Number(e.target.value))} />
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </Card>
                                                            )
                                                        })}
                                                    </AccordionContent>
                                                </AccordionItem>
                                            ))}
                                        </Accordion>
                                    </TabsContent>
                                ))}
                            </Tabs>
                        </CardContent>
                    </Card>
                </div>
            </main>
        </div>
    );
}
