
'use client';

import * as React from 'react';
import { useState, useEffect, useMemo } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { TeacherHeader } from '@/components/teacher/teacher-header';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowLeft, Loader2, Save, Upload, X, Library, Star, Coins } from 'lucide-react';
import { doc, getDoc, updateDoc, collection, getDocs, onSnapshot } from 'firebase/firestore';
import { db, auth, app } from '@/lib/firebase';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { useToast } from '@/hooks/use-toast';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { QuestHub, Company } from '@/lib/quests';
import { Skeleton } from '@/components/ui/skeleton';
import Image from 'next/image';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { v4 as uuidv4 } from 'uuid';
import { cn } from '@/lib/utils';
import { MapGallery } from '@/components/teacher/map-gallery';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { useGuild } from '@/context/GuildContext';

const ImageUploader = ({ label, imageUrl, onUploadSuccess, teacherUid, storagePath, onGalleryOpen }: {
  label: string;
  imageUrl: string;
  onUploadSuccess: (url: string) => void;
  teacherUid: string;
  storagePath: string;
  onGalleryOpen?: () => void;
}) => {
    const { toast } = useToast();
    const [file, setFile] = useState<File | null>(null);
    const [isUploading, setIsUploading] = useState(false);

    const handleUpload = async () => {
        if (!file || !teacherUid) {
            toast({ variant: 'destructive', title: 'No File Selected' });
            return;
        }
        setIsUploading(true);
        try {
            const storage = getStorage(app);
            const imageId = uuidv4();
            const fullStoragePath = `${storagePath}/${teacherUid}/${imageId}`;
            const storageRef = ref(storage, fullStoragePath);
            await uploadBytes(storageRef, file);
            const downloadUrl = await getDownloadURL(storageRef);
            onUploadSuccess(downloadUrl);
            toast({ title: 'Upload Successful!', description: `${label} image has been updated.` });
        } catch (error) {
            console.error("Error uploading image:", error);
            toast({ variant: 'destructive', title: 'Upload Failed' });
        } finally {
            setIsUploading(false);
            setFile(null);
        }
    };

    return (
        <div className="space-y-2 p-3 border rounded-md">
            <Label className="text-base font-medium">{label}</Label>
            <div className="flex items-center gap-2 flex-wrap">
                <Label htmlFor={`upload-${label}`} className={cn(buttonVariants({ variant: 'outline' }), "cursor-pointer")}>
                    <Upload className="mr-2 h-4 w-4" />
                    Choose File
                </Label>
                <Input id={`upload-${label}`} type="file" accept="image/*" onChange={(e) => setFile(e.target.files ? e.target.files[0] : null)} className="hidden" disabled={isUploading}/>
                {onGalleryOpen && (
                     <Button variant="outline" onClick={onGalleryOpen}>
                        <Library className="mr-2 h-4 w-4" /> Choose From Library
                    </Button>
                )}
                {file && (
                    <>
                        <Button onClick={handleUpload} disabled={!file || isUploading}>
                            {isUploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                            Upload
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => setFile(null)}><X className="h-4 w-4" /></Button>
                    </>
                )}
            </div>
            {file && <p className="text-sm text-muted-foreground">Selected: {file.name}</p>}
            {imageUrl && (
                <div className="mt-2">
                    <Image src={imageUrl} alt={`${label} preview`} width={200} height={100} className="rounded-md object-contain border bg-secondary" />
                </div>
            )}
        </div>
    );
};


export default function EditQuestHubPage() {
    const router = useRouter();
    const params = useParams();
    const hubId = params.id as string;
    const { toast } = useToast();
    const [isSaving, setIsSaving] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [teacher, setTeacher] = useState<User | null>(null);
    const [teacherData, setTeacherData] = useState<{ worldMapUrl?: string }>({});
    const [isGalleryOpen, setIsGalleryOpen] = useState(false);
    
    const [hub, setHub] = useState<Partial<QuestHub> | null>(null);
    const [companies, setCompanies] = useState<Company[]>([]);
    const [assignedCompanyIds, setAssignedCompanyIds] = useState<string[]>([]);
    const [isVisibleToAll, setIsVisibleToAll] = useState(true);

    const { activeGuild } = useGuild();
    const [mainTeacherUid, setMainTeacherUid] = useState<string | null>(null);

    const worldMapUrl = useMemo(() => {
        return activeGuild?.worldMapUrl || teacherData.worldMapUrl || "https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Map%20Images%2FWorld%20Map.JPG?alt=media&token=2d88af7d-a54c-4f34-b4c7-1a7c04485b8b";
    }, [activeGuild, teacherData]);
    
    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async user => {
            if (user) {
                setTeacher(user);
                const teacherDocRef = doc(db, 'teachers', user.uid);
                const teacherDocSnap = await getDoc(teacherDocRef);
                if (teacherDocSnap.exists() && teacherDocSnap.data().accountType === 'co-teacher') {
                    setMainTeacherUid(teacherDocSnap.data().mainTeacherUid);
                } else {
                    setMainTeacherUid(user.uid);
                }
            } else {
                router.push('/teacher/login');
            }
        });
        return () => unsubscribe();
    }, [router]);

    useEffect(() => {
        if (!hubId || !mainTeacherUid) return;
        const fetchData = async () => {
            setIsLoading(true);
            try {
                const hubRef = doc(db, 'teachers', mainTeacherUid, 'questHubs', hubId);
                const hubSnap = await getDoc(hubRef);

                if (hubSnap.exists()) {
                    const hubData = { id: hubSnap.id, ...hubSnap.data() } as QuestHub;
                    setHub(hubData);
                    setAssignedCompanyIds(hubData.assignedCompanyIds || []);
                    setIsVisibleToAll(hubData.isVisibleToAll ?? true);
                } else {
                    toast({ variant: 'destructive', title: 'Not Found', description: 'This hub could not be found.' });
                    router.push('/teacher/quests');
                }

                const companiesQuery = collection(db, 'teachers', mainTeacherUid, 'companies');
                const unsubCompanies = onSnapshot(companiesQuery, (snapshot) => {
                    setCompanies(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Company)));
                });

                const teacherRef = doc(db, 'teachers', mainTeacherUid);
                const unsubTeacher = onSnapshot(teacherRef, (teacherSnap) => {
                     if (teacherSnap.exists()) {
                        setTeacherData(teacherSnap.data() as { worldMapUrl?: string });
                    }
                });

                return () => { unsubCompanies(); unsubTeacher(); };
            } catch (error) {
                console.error("Error fetching data:", error);
                toast({ variant: 'destructive', title: 'Error', description: 'Failed to load hub data.' });
            } finally {
                setIsLoading(false);
            }
        }
        fetchData();
    }, [hubId, router, toast, mainTeacherUid]);

    const handleFieldChange = (field: keyof QuestHub, value: any) => {
        setHub(prev => prev ? ({ ...prev, [field]: value }) : null);
    }
    
    const handleMapDrag = (e: React.MouseEvent<HTMLDivElement, MouseEvent>) => {
        const map = e.currentTarget;
        const rect = map.getBoundingClientRect();

        const updatePosition = (moveEvent: MouseEvent) => {
            const x = ((moveEvent.clientX - rect.left) / rect.width) * 100;
            const y = ((moveEvent.clientY - rect.top) / rect.height) * 100;
            handleFieldChange('coordinates', { x, y });
        };

        const stopDragging = () => {
            document.removeEventListener('mousemove', updatePosition);
            document.removeEventListener('mouseup', stopDragging);
        };

        document.addEventListener('mousemove', updatePosition);
        document.addEventListener('mouseup', stopDragging);
    };

    const handleCompanyCheckboxChange = (companyId: string, checked: boolean) => {
        setAssignedCompanyIds(prev => 
            checked ? [...prev, companyId] : prev.filter(id => id !== companyId)
        );
    };

    const handleSaveChanges = async () => {
        if (!hub?.name || hub?.hubOrder === undefined || !mainTeacherUid || !hub.id) {
            toast({ variant: 'destructive', title: 'Validation Error', description: 'Hub name and order are required.' });
            return;
        }
        setIsSaving(true);
        try {
            const hubRef = doc(db, 'teachers', mainTeacherUid, 'questHubs', hub.id);
            const dataToSave: Partial<QuestHub> = {
                name: hub.name,
                hubOrder: hub.hubType === 'sidequest' ? 0 : hub.hubOrder,
                worldMapUrl: hub.worldMapUrl,
                coordinates: hub.coordinates,
                areRewardsEnabled: hub.areRewardsEnabled ?? false,
                rewardXp: hub.rewardXp ?? 0,
                rewardGold: hub.rewardGold ?? 0,
                isVisibleToAll,
                assignedCompanyIds: isVisibleToAll ? [] : assignedCompanyIds,
                isActive: hub.isActive ?? true,
            };

            await updateDoc(hubRef, dataToSave);
            toast({ title: 'Hub Updated!', description: 'Your changes have been saved.' });
            router.push('/teacher/quests');
        } catch (error) {
            console.error("Error updating hub:", error);
            toast({ variant: 'destructive', title: 'Save Failed', description: 'Could not update the hub.' });
        } finally {
            setIsSaving(false);
        }
    }
    
    const companiesInGuild = useMemo(() => {
        const hubGuildId = hub?.guildId || 'primary';
        return companies.filter(c => (c.guildId || 'primary') === hubGuildId);
    }, [companies, hub]);

    if (isLoading || !hub || !teacher) {
        return (
            <div className="flex min-h-screen w-full flex-col bg-muted/40">
                <TeacherHeader />
                <main className="flex-1 p-4 md:p-6 lg:p-8">
                    <div className="max-w-4xl mx-auto space-y-6">
                        <Skeleton className="h-10 w-48" />
                        <Skeleton className="h-96 w-full" />
                    </div>
                </main>
            </div>
        )
    }

    return (
        <>
            <MapGallery isOpen={isGalleryOpen} onOpenChange={setIsGalleryOpen} onMapSelect={(url) => handleFieldChange('worldMapUrl', url)} />
            <div className="relative flex min-h-screen w-full flex-col">
                {worldMapUrl && (
                    <div 
                      className="absolute inset-0 -z-10"
                      style={{
                          backgroundImage: `url('${worldMapUrl}')`,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center',
                          opacity: 0.5,
                          backgroundAttachment: 'fixed',
                      }}
                    />
                )}
                <TeacherHeader />
                <main className="flex-1 p-4 md:p-6 lg:p-8">
                    <div className="max-w-4xl mx-auto space-y-6">
                        <Button variant="outline" onClick={() => router.push('/teacher/quests')}>
                            <ArrowLeft className="mr-2 h-4 w-4" /> Back to Quest Archives
                        </Button>
                        <Card className="bg-card/90">
                            <CardHeader>
                                <CardTitle>Edit Quest Hub</CardTitle>
                                <CardDescription>Modify the details for "{hub.name}".</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-6">
                                <div className="space-y-2">
                                    <Label htmlFor="hub-name">Hub Name</Label>
                                    <Input id="hub-name" value={hub.name || ''} onChange={(e) => handleFieldChange('name', e.target.value)} disabled={isSaving} />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="hub-order">Hub Order</Label>
                                    <Input 
                                        id="hub-order" 
                                        type="number" 
                                        value={hub.hubType === 'sidequest' ? '' : (hub.hubOrder ?? '')} 
                                        onChange={(e) => handleFieldChange('hubOrder', Number(e.target.value))} 
                                        disabled={isSaving || hub.hubType === 'sidequest'} 
                                    />
                                    {hub.hubType === 'sidequest' && <p className="text-xs text-muted-foreground">Order is not applicable for Side Quest hubs.</p>}
                                </div>
                                
                                <ImageUploader 
                                    label="Hub's Regional Map" 
                                    imageUrl={hub.worldMapUrl || ''} 
                                    onUploadSuccess={(url) => handleFieldChange('worldMapUrl', url)} 
                                    teacherUid={teacher.uid}
                                    storagePath="hub-maps"
                                    onGalleryOpen={() => setIsGalleryOpen(true)}
                                />

                                <div className="pt-4 space-y-2">
                                    <Label>Position Hub on World Map</Label>
                                    <div 
                                        className="relative aspect-[2048/1536] rounded-lg overflow-hidden bg-muted/50 border cursor-grab"
                                        onMouseDown={(e) => handleMapDrag(e)}
                                    >
                                        <Image
                                            src={worldMapUrl}
                                            alt="World Map for Placement"
                                            fill
                                            className="object-contain"
                                            priority
                                        />
                                        {hub.coordinates && (
                                            <div
                                                className="absolute -translate-x-1/2 -translate-y-1/2 cursor-grabbing"
                                                style={{
                                                    left: `${hub.coordinates.x}%`,
                                                    top: `${hub.coordinates.y}%`,
                                                }}
                                            >
                                                <div className="w-5 h-5 bg-yellow-400 rounded-full ring-2 ring-white shadow-xl animate-pulse-glow"></div>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                <Card className="bg-secondary/50">
                                    <CardHeader>
                                        <CardTitle>Hub Visibility & Status</CardTitle>
                                    </CardHeader>
                                    <CardContent className="space-y-4">
                                        <div className="flex items-center space-x-2">
                                            <Switch
                                                id="hub-active"
                                                checked={hub.isActive ?? true}
                                                onCheckedChange={(checked) => handleFieldChange('isActive', checked)}
                                            />
                                            <Label htmlFor="hub-active">{hub.isActive ?? true ? "Hub is Active" : "Hub is Deactivated"}</Label>
                                        </div>
                                        <div className="flex items-center space-x-2">
                                            <Checkbox
                                                id="visible-to-all"
                                                checked={isVisibleToAll}
                                                onCheckedChange={(checked) => setIsVisibleToAll(!!checked)}
                                            />
                                            <Label htmlFor="visible-to-all">Visible to All Students</Label>
                                        </div>
                                        
                                        {!isVisibleToAll && (
                                            <div className="space-y-2 pt-4 border-t animate-in fade-in-50">
                                                <h4 className="font-semibold">Assign to Companies in "{activeGuild?.name}":</h4>
                                                <div className="grid grid-cols-2 gap-2">
                                                    {companiesInGuild.map(company => (
                                                        <div key={company.id} className="flex items-center space-x-2">
                                                            <Checkbox
                                                                id={`company-${company.id}`}
                                                                checked={assignedCompanyIds.includes(company.id)}
                                                                onCheckedChange={(checked) => handleCompanyCheckboxChange(company.id, !!checked)}
                                                            />
                                                            <Label htmlFor={`company-${company.id}`}>{company.name}</Label>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </CardContent>
                                </Card>
                                
                                <Card className="bg-secondary/50">
                                    <CardHeader>
                                        <CardTitle>Chapter Completion Rewards</CardTitle>
                                        <CardDescription>Optionally award XP and Gold to students for completing any chapter within this hub.</CardDescription>
                                    </CardHeader>
                                    <CardContent className="space-y-4">
                                        <div className="flex items-center space-x-2">
                                            <Switch 
                                                id="enable-rewards" 
                                                checked={hub.areRewardsEnabled} 
                                                onCheckedChange={(checked) => handleFieldChange('areRewardsEnabled', checked)} 
                                            />
                                            <Label htmlFor="enable-rewards">Enable Rewards for this Hub</Label>
                                        </div>

                                        {hub.areRewardsEnabled && (
                                            <div className="grid grid-cols-2 gap-4 animate-in fade-in-50">
                                                <div className="space-y-2">
                                                    <Label htmlFor="reward-xp" className="flex items-center gap-1"><Star className="h-4 w-4 text-yellow-400" /> XP Reward</Label>
                                                    <Input id="reward-xp" type="number" value={hub.rewardXp ?? ''} onChange={(e) => handleFieldChange('rewardXp', Number(e.target.value))} placeholder="e.g., 25" />
                                                </div>
                                                <div className="space-y-2">
                                                     <Label htmlFor="reward-gold" className="flex items-center gap-1"><Coins className="h-4 w-4 text-amber-500" /> Gold Reward</Label>
                                                    <Input id="reward-gold" type="number" value={hub.rewardGold ?? ''} onChange={(e) => handleFieldChange('rewardGold', Number(e.target.value))} placeholder="e.g., 10" />
                                                </div>
                                            </div>
                                        )}
                                    </CardContent>
                                </Card>

                                <div className="flex justify-end pt-4 border-t">
                                    <Button size="lg" onClick={handleSaveChanges} disabled={isSaving}>
                                    {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                                        Save Changes
                                    </Button>
                                </div>
                            </CardContent>
                        </Card>
                    </div>
                </main>
            </div>
        </>
    )
}
