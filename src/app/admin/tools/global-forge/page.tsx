

'use client';

import React, { useState, useEffect, useMemo, useCallback, Suspense, lazy } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { db, auth, app } from '@/lib/firebase';
import { collection, onSnapshot, doc, getDoc, addDoc, updateDoc, deleteDoc, serverTimestamp, query, orderBy, writeBatch, getDocs, where, arrayRemove } from 'firebase/firestore';
import { TeacherHeader } from '@/components/teacher/teacher-header';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ArrowLeft, Diamond, Loader2, Upload, X, Save, PlusCircle, Edit, Trash2, Scissors, CheckCircle, Eye, EyeOff, Box, Dna, Wand2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { addArmorPiece, updateArmorPiece, deleteArmorPiece } from '@/ai/flows/manage-forge';
import { addMonster, updateMonster, deleteMonster } from '@/ai/flows/manage-monsters';
import type { ArmorPiece, ArmorSlot, ArmorClassRequirement, Hairstyle, BaseBody, HairstyleColor, Monster, MonsterDifficulty } from '@/lib/forge';
import { v4 as uuidv4 } from 'uuid';
import NextImage from 'next/image';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Skeleton } from '@/components/ui/skeleton';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Switch } from '@/components/ui/switch';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';


async function createNewSet(setName: string) {
    if (!setName.trim()) return { success: false, error: 'Set name cannot be empty.' };
    try {
        const setsRef = collection(db, 'armorSets');
        await addDoc(setsRef, { name: setName, createdAt: serverTimestamp() });
        return { success: true };
    } catch (error: any) {
        return { success: false, error: error.message };
    }
}

async function deleteSet(setId: string) {
    if (!setId) return { success: false, error: 'Set ID cannot be empty.' };
    try {
        const setRef = doc(db, 'armorSets', setId);
        await deleteDoc(setRef);
        return { success: true };
    } catch (error: any) {
        return { success: false, error: error.message };
    }
}


// --- DIALOGS ---

const HairstyleEditorDialog = ({ isOpen, onOpenChange, hairstyle, onSave, existingSetNames }: {
    isOpen: boolean;
    onOpenChange: (isOpen: boolean) => void;
    hairstyle: Partial<ArmorPiece> | null;
    onSave: () => void;
    existingSetNames: string[];
}) => {
    const { toast } = useToast();
    const [formData, setFormData] = useState<Partial<ArmorPiece>>({});
    const [isSaving, setIsSaving] = useState(false);
    const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
    const [colorImageFiles, setColorImageFiles] = useState<{ [key: string]: File | null }>({});


    useEffect(() => {
        if (isOpen) {
            const defaultColors = Array(8).fill({ name: '', imageUrl: '', thumbnailUrl: '' });
            const defaultData: Partial<ArmorPiece> = {
                name: '', description: '', imageUrl: '', thumbnailUrl: '',
                slot: 'Hairstyle' as ArmorSlot,
                classRequirement: 'Any' as ArmorClassRequirement,
                levelRequirement: 1, goldCost: 0, isPublished: false, setName: '',
                maleColorImages: defaultColors,
                femaleColorImages: defaultColors,
            };
            
            const hairstyleData = hairstyle ? {
                ...defaultData,
                ...hairstyle,
                 maleColorImages: hairstyle.maleColorImages && hairstyle.maleColorImages.length > 0 ? [...hairstyle.maleColorImages, ...Array(8).fill({name: '', imageUrl: '', thumbnailUrl: ''})].slice(0, 8) : defaultColors,
                 femaleColorImages: hairstyle.femaleColorImages && hairstyle.femaleColorImages.length > 0 ? [...hairstyle.femaleColorImages, ...Array(8).fill({name: '', imageUrl: '', thumbnailUrl: ''})].slice(0, 8) : defaultColors,
            } : defaultData;

            setFormData(hairstyleData);
            setColorImageFiles({});
        }
    }, [isOpen, hairstyle]);
    
     const handleInputChange = (field: keyof ArmorPiece, value: any) => {
        setFormData(prev => ({...prev, [field]: value}));
    };
    
    const handleSetChange = (value: string) => {
        const finalValue = value === '--none--' ? '' : value;
        handleInputChange('setName', finalValue);
    }
    
    const handleColorInputChange = (gender: 'male' | 'female', index: number, field: 'name', value: string) => {
        setFormData(prev => {
            const newColors = [...(gender === 'male' ? prev.maleColorImages : prev.femaleColorImages) || []] as HairstyleColor[];
            newColors[index] = { ...newColors[index], [field]: value };
            return {
                ...prev,
                [gender === 'male' ? 'maleColorImages' : 'femaleColorImages']: newColors,
            };
        });
    };
    
    const handleColorFileSelect = (key: string, file: File | null) => {
        setColorImageFiles(prev => ({ ...prev, [key]: file }));
    };

    const handleFileUpload = async (file: File, path: string) => {
        const storage = getStorage(app);
        const imageId = uuidv4();
        const storageRef = ref(storage, `${path}/${imageId}`);
        await uploadBytes(storageRef, file);
        return await getDownloadURL(storageRef);
    };

    const handleSingleImageUpload = async (file: File | null, type: 'imageUrl' | 'thumbnailUrl') => {
        if (!file) return;
        setUploadingSlot(type);
        try {
            const downloadUrl = await handleFileUpload(file, 'armor-pieces');
            handleInputChange(type as keyof ArmorPiece, downloadUrl);
            toast({ title: `Image for ${type.replace(/_/g, ' ')} uploaded.` });
        } catch (error) {
            toast({ variant: 'destructive', title: 'Upload Failed' });
        } finally {
            setUploadingSlot(null);
        }
    };
    
    const handleSave = async () => {
        setIsSaving(true);
        try {
            if (!formData.name) {
                throw new Error('Please fill out all required fields.');
            }

            const dataToSave: Partial<ArmorPiece> = { ...formData };
            const tempId = formData.id || uuidv4();

            const uploadPromises: Promise<void>[] = [];
            const newMaleColorImages = [...(dataToSave.maleColorImages || [])];
            const newFemaleColorImages = [...(dataToSave.femaleColorImages || [])];

            const uploadColorImage = async (gender: 'male' | 'female', index: number, type: 'imageUrl' | 'thumbnailUrl') => {
                const fileKey = `${gender}-${type}-${index}`;
                const file = colorImageFiles[fileKey];
                if (file) {
                    const downloadUrl = await handleFileUpload(file, `armor-pieces/hairstyles/${tempId}`);
                    const colorImages = gender === 'male' ? newMaleColorImages : newFemaleColorImages;
                    if (colorImages[index]) {
                        (colorImages[index] as any)[type] = downloadUrl;
                    }
                }
            };

            for (let i = 0; i < 8; i++) {
                uploadPromises.push(uploadColorImage('male', i, 'imageUrl'));
                uploadPromises.push(uploadColorImage('male', i, 'thumbnailUrl'));
                uploadPromises.push(uploadColorImage('female', i, 'imageUrl'));
                uploadPromises.push(uploadColorImage('female', i, 'thumbnailUrl'));
            }
            
            await Promise.all(uploadPromises);
            dataToSave.maleColorImages = newMaleColorImages;
            dataToSave.femaleColorImages = newFemaleColorImages;
            
            dataToSave.slot = 'Hairstyle';

            const result = dataToSave.id
                ? await updateArmorPiece(dataToSave as ArmorPiece)
                : await addArmorPiece({ ...dataToSave, id: tempId } as any);
            
            if (result.success) {
                toast({ title: 'Hairstyle Updated', description: "Your changes have been saved." });
                onSave();
                onOpenChange(false);
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Save Failed', description: error.message });
        } finally {
            setIsSaving(false);
        }
    };
    
    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-4xl">
                <DialogHeader>
                    <DialogTitle>{formData.id ? 'Edit' : 'Create'} Hairstyle</DialogTitle>
                </DialogHeader>
                <ScrollArea className="max-h-[70vh] pr-4">
                    <div className="space-y-4">
                        {/* Basic Info */}
                         <div className="space-y-2">
                            <Label htmlFor="hair-name">Name</Label>
                            <Input id="hair-name" value={formData.name || ''} onChange={e => handleInputChange('name', e.target.value)} />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="hair-set-name">Set Name</Label>
                            <Select value={formData.setName || '--none--'} onValueChange={handleSetChange}>
                                <SelectTrigger><SelectValue placeholder="Select a set..."/></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="--none--">None</SelectItem>
                                    {existingSetNames.map(name => (
                                        <SelectItem key={name} value={name}>{name}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="hair-desc">Description</Label>
                            <Textarea id="hair-desc" value={formData.description || ''} onChange={e => handleInputChange('description', e.target.value)} />
                        </div>

                         {/* Image Uploads */}
                        <div className="grid grid-cols-2 gap-4">
                           <div className="p-4 border rounded-md space-y-2">
                                <Label>Display Image (for Armory)</Label>
                                <Input type="file" onChange={e => handleSingleImageUpload(e.target.files?.[0] || null, 'imageUrl')} disabled={uploadingSlot === 'imageUrl'} />
                                {uploadingSlot === 'imageUrl' && <Loader2 className="animate-spin" />}
                                {formData.imageUrl && <NextImage src={formData.imageUrl} alt="Display" width={80} height={80} className="rounded-md border" />}
                            </div>
                            <div className="p-4 border rounded-md space-y-2">
                                <Label>Thumbnail Image (for Forge)</Label>
                                <Input type="file" onChange={e => handleSingleImageUpload(e.target.files?.[0] || null, 'thumbnailUrl')} disabled={uploadingSlot === 'thumbnailUrl'} />
                                {uploadingSlot === 'thumbnailUrl' && <Loader2 className="animate-spin" />}
                                {formData.thumbnailUrl && <NextImage src={formData.thumbnailUrl} alt="Thumbnail" width={80} height={80} className="rounded-md border" />}
                            </div>
                        </div>

                        {/* Color Variations */}
                        <Card className="p-4">
                            <CardHeader>
                                <CardTitle>Hairstyle Color Variations</CardTitle>
                                <CardDescription>Upload up to 8 modular images and their corresponding thumbnails.</CardDescription>
                            </CardHeader>
                            <CardContent className="grid grid-cols-2 gap-6">
                                <div className="space-y-4">
                                    <h4 className="font-semibold">Male Colors</h4>
                                    {Array.from({length: 8}, (_,i) => i).map(index => (
                                        <div key={`male-${index}`} className="p-2 border rounded-md space-y-2">
                                            <Label className="font-medium">Color {index + 1}</Label>
                                            <Input placeholder="Color Name (e.g., Blonde)" value={formData.maleColorImages?.[index]?.name || ''} onChange={(e) => handleColorInputChange('male', index, 'name', e.target.value)} />
                                            <div className="flex gap-2 items-start">
                                                <div className="flex-1">
                                                    <Label htmlFor={`male_imageUrl_${index}`} className="text-xs">Modular Image</Label>
                                                    <Input type="file" id={`male_imageUrl_${index}`} onChange={(e) => handleColorFileSelect(`male-imageUrl-${index}`, e.target.files?.[0] || null)} />
                                                </div>
                                                {formData.maleColorImages?.[index]?.imageUrl && <NextImage src={formData.maleColorImages[index].imageUrl} alt="Modular" width={40} height={40} className="rounded-sm border"/>}
                                            </div>
                                             <div className="flex gap-2 items-start">
                                                <div className="flex-1">
                                                    <Label htmlFor={`male_thumbnailUrl_${index}`} className="text-xs">Thumbnail Image</Label>
                                                    <Input type="file" id={`male_thumbnailUrl_${index}`} onChange={(e) => handleColorFileSelect(`male-thumbnailUrl-${index}`, e.target.files?.[0] || null)} />
                                                </div>
                                                {formData.maleColorImages?.[index]?.thumbnailUrl && <NextImage src={formData.maleColorImages[index].thumbnailUrl} alt="Thumbnail" width={40} height={40} className="rounded-sm border"/>}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                                <div className="space-y-4">
                                    <h4 className="font-semibold">Female Colors</h4>
                                     {Array.from({length: 8}, (_,i) => i).map(index => (
                                        <div key={`female-${index}`} className="p-2 border rounded-md space-y-2">
                                            <Label className="font-medium">Color {index + 1}</Label>
                                            <Input placeholder="Color Name (e.g., Blonde)" value={formData.femaleColorImages?.[index]?.name || ''} onChange={(e) => handleColorInputChange('female', index, 'name', e.target.value)} />
                                            <div className="flex gap-2 items-start">
                                                <div className="flex-1">
                                                    <Label htmlFor={`female_imageUrl_${index}`} className="text-xs">Modular Image</Label>
                                                    <Input type="file" id={`female_imageUrl_${index}`} onChange={(e) => handleColorFileSelect(`female-imageUrl-${index}`, e.target.files?.[0] || null)} />
                                                </div>
                                                {formData.femaleColorImages?.[index]?.imageUrl && <NextImage src={formData.femaleColorImages[index].imageUrl} alt="Modular" width={40} height={40} className="rounded-sm border"/>}
                                            </div>
                                            <div className="flex gap-2 items-start">
                                                <div className="flex-1">
                                                    <Label htmlFor={`female_thumbnailUrl_${index}`} className="text-xs">Thumbnail Image</Label>
                                                    <Input type="file" id={`female_thumbnailUrl_${index}`} onChange={(e) => handleColorFileSelect(`female-thumbnailUrl-${index}`, e.target.files?.[0] || null)} />
                                                </div>
                                                {formData.femaleColorImages?.[index]?.thumbnailUrl && <NextImage src={formData.femaleColorImages[index].thumbnailUrl} alt="Thumbnail" width={40} height={40} className="rounded-sm border"/>}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </CardContent>
                        </Card>
                        
                        {/* Requirements */}
                         <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="hair-level-req">Level Req.</Label>
                                <Input id="hair-level-req" type="number" value={formData.levelRequirement || ''} onChange={e => handleInputChange('levelRequirement', e.target.value)} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="hair-gold-cost">Gold Cost</Label>
                                <Input id="hair-gold-cost" type="number" value={formData.goldCost || ''} onChange={e => handleInputChange('goldCost', e.target.value)} />
                            </div>
                        </div>

                        {/* Publish Toggle */}
                         <div className="flex items-center space-x-2 pt-4">
                            <Switch id="hairstyle-published" checked={formData.isPublished} onCheckedChange={(checked) => handleInputChange('isPublished', checked)} />
                            <Label htmlFor="hairstyle-published">Published to Students</Label>
                        </div>
                    </div>
                </ScrollArea>
                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                    <Button onClick={handleSave} disabled={isSaving}>
                        {isSaving ? <Loader2 className="mr-2 animate-spin" /> : <Save className="mr-2" />}
                        Save Changes
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}


const SetCreatorDialog = ({ isOpen, onOpenChange, onSetCreated }: {
    isOpen: boolean;
    onOpenChange: (isOpen: boolean) => void;
    onSetCreated: () => void;
}) => {
    const { toast } = useToast();
    const [setName, setSetName] = useState('');
    const [isSaving, setIsSaving] = useState(false);

    const handleSave = async () => {
        setIsSaving(true);
        const result = await createNewSet(setName);
        if (result.success) {
            toast({ title: 'Set Created', description: `The set "${setName}" is now available.` });
            onSetCreated();
            onOpenChange(false);
            setSetName('');
        } else {
            toast({ variant: 'destructive', title: 'Error', description: result.error });
        }
        setIsSaving(false);
    }

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Create New Armor Set</DialogTitle>
                    <DialogDescription>Enter the name for a new armor set. You can assign pieces to this set in the editor.</DialogDescription>
                </DialogHeader>
                <div className="py-4">
                    <Label htmlFor="new-set-name">Set Name</Label>
                    <Input id="new-set-name" value={setName} onChange={e => setSetName(e.target.value)} placeholder="e.g., Dragonscale Armor" />
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                    <Button onClick={handleSave} disabled={isSaving || !setName.trim()}>
                        {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>} Create Set
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}

const ManageSetsDialog = ({ isOpen, onOpenChange, armorSets }: {
    isOpen: boolean;
    onOpenChange: (isOpen: boolean) => void;
    armorSets: {id: string, name: string}[];
}) => {
    const { toast } = useToast();
    const [deletingId, setDeletingId] = useState<string | null>(null);

    const handleDeleteSet = async (setId: string) => {
        setDeletingId(setId);
        const result = await deleteSet(setId);
        if (result.success) {
            toast({ title: 'Set Deleted' });
        } else {
            toast({ variant: 'destructive', title: 'Error', description: result.error });
        }
        setDeletingId(null);
    }
    
    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Manage Armor Sets</DialogTitle>
                    <DialogDescription>Delete sets you no longer need. This will not affect armor pieces already assigned to this set name.</DialogDescription>
                </DialogHeader>
                <ScrollArea className="max-h-96">
                    <div className="py-4 space-y-2">
                        {armorSets.length > 0 ? armorSets.map(set => (
                            <div key={set.id} className="flex items-center justify-between p-2 border rounded-md">
                                <span className="font-semibold">{set.name}</span>
                                 <Button variant="ghost" size="icon" onClick={() => handleDeleteSet(set.id)} disabled={deletingId === set.id}>
                                    {deletingId === set.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4 text-destructive" />}
                                </Button>
                            </div>
                        )) : <p className="text-muted-foreground text-center">No sets created yet.</p>}
                    </div>
                </ScrollArea>
            </DialogContent>
        </Dialog>
    );
}

const ArmorEditorDialog = ({ isOpen, onOpenChange, armor, onSave, existingSetNames, itemType = 'armor' }: {
    isOpen: boolean;
    onOpenChange: (isOpen: boolean) => void;
    armor: Partial<ArmorPiece> | null;
    onSave: () => void;
    existingSetNames: string[];
    itemType?: 'armor' | 'pet';
}) => {
    const { toast } = useToast();
    const [formData, setFormData] = useState<Partial<ArmorPiece>>({});
    const [isSaving, setIsSaving] = useState(false);
    const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
    
    useEffect(() => {
        if (isOpen) {
            const initialSlot = itemType === 'pet' ? 'Pet' : 'Helmet';
            const defaultData: Partial<ArmorPiece> = {
                name: '', description: '', imageUrl: '', thumbnailUrl: '',
                modularImageUrl: '', modularImageUrlMale: '', modularImageUrlFemale: '',
                slot: initialSlot as ArmorSlot,
                classRequirement: 'Any' as ArmorClassRequirement,
                levelRequirement: 1, goldCost: 0, isPublished: false, setName: '',
            };
            
            const armorData = armor ? { ...defaultData, ...armor } : defaultData;

            setFormData(armorData);
        }
    }, [isOpen, armor, itemType]);

    const handleInputChange = (field: keyof ArmorPiece, value: any) => {
        setFormData(prev => ({...prev, [field]: value}));
    };

    const handleSetChange = (value: string) => {
        const finalValue = value === '--none--' ? '' : value;
        handleInputChange('setName', finalValue);
    }
    
    const handleFileUpload = async (file: File, path: string) => {
        const storage = getStorage(app);
        const imageId = uuidv4();
        const storageRef = ref(storage, `${path}/${imageId}`);
        await uploadBytes(storageRef, file);
        return await getDownloadURL(storageRef);
    };

    const handleSingleImageUpload = async (file: File | null, type: 'imageUrl' | 'thumbnailUrl' | 'modularImageUrl' | 'modularImageUrlMale' | 'modularImageUrlFemale') => {
        if (!file) return;
        
        setUploadingSlot(type);

        try {
            const downloadUrl = await handleFileUpload(file, 'armor-pieces');
            handleInputChange(type as keyof ArmorPiece, downloadUrl);
            toast({ title: `Image for ${type.replace(/_/g, ' ')} uploaded.` });
        } catch (error) {
            toast({ variant: 'destructive', title: 'Upload Failed' });
        } finally {
            setUploadingSlot(null);
        }
    };

    const handleSave = async () => {
        setIsSaving(true);
        try {
            if (!formData.name || !formData.description || !formData.imageUrl || !formData.slot || !formData.classRequirement) {
                throw new Error('Please fill out all required fields.');
            }

            const dataToSave: Partial<ArmorPiece> = { ...formData };
            const tempId = formData.id || uuidv4();

            const result = dataToSave.id
                ? await updateArmorPiece(dataToSave as ArmorPiece)
                : await addArmorPiece({ ...dataToSave, id: tempId } as any);
            
            if (result.success) {
                toast({ title: itemType === 'pet' ? 'Pet Updated' : 'Item Updated', description: "Your changes have been saved." });
                onSave();
                onOpenChange(false);
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Save Failed', description: error.message });
        } finally {
            setIsSaving(false);
        }
    };

    const needsGenderedUploader = ['chest', 'legs', 'hands', 'feet', 'Helmet'].includes(formData.slot || '');
    const needsSingleUploader = formData.slot === 'shoulders';

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-4xl">
                <DialogHeader>
                    <DialogTitle>{formData.id ? 'Edit' : 'Create'} {itemType === 'pet' ? 'Pet' : 'Armor Piece'}</DialogTitle>
                </DialogHeader>
                <ScrollArea className="max-h-[70vh] pr-4">
                <div className="grid gap-4 py-4">
                     <div className="space-y-2">
                        <Label htmlFor="armor-name">Name</Label>
                        <Input id="armor-name" value={formData.name || ''} onChange={e => handleInputChange('name', e.target.value)} />
                    </div>
                     <div className="space-y-2">
                        <Label htmlFor="set-name">Set Name</Label>
                         <Select value={formData.setName || '--none--'} onValueChange={handleSetChange}>
                             <SelectTrigger><SelectValue placeholder="Select a set..."/></SelectTrigger>
                             <SelectContent>
                                 <SelectItem value="--none--">None</SelectItem>
                                 {existingSetNames.map(name => (
                                     <SelectItem key={name} value={name}>{name}</SelectItem>
                                 ))}
                             </SelectContent>
                         </Select>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="armor-desc">Description</Label>
                        <Textarea id="armor-desc" value={formData.description || ''} onChange={e => handleInputChange('description', e.target.value)} />
                    </div>
                    
                    <div className="p-4 border rounded-md space-y-2">
                        <Label>Display Image (for store/inventory)</Label>
                        <Input type="file" onChange={e => handleSingleImageUpload(e.target.files?.[0] || null, 'imageUrl')} disabled={uploadingSlot === 'imageUrl'} />
                        {uploadingSlot === 'imageUrl' && <Loader2 className="animate-spin" />}
                        {formData.imageUrl && <NextImage src={formData.imageUrl} alt="Display" width={80} height={80} className="rounded-md border" />}
                    </div>
                     <div className="p-4 border rounded-md space-y-2">
                        <Label>Thumbnail Image</Label>
                        <Input type="file" onChange={e => handleSingleImageUpload(e.target.files?.[0] || null, 'thumbnailUrl')} disabled={uploadingSlot === 'thumbnailUrl'} />
                        {uploadingSlot === 'thumbnailUrl' && <Loader2 className="animate-spin" />}
                        {formData.thumbnailUrl && <NextImage src={formData.thumbnailUrl} alt="Thumbnail" width={80} height={80} className="rounded-md border" />}
                    </div>
                    
                    {needsGenderedUploader ? (
                        <>
                            <div className="p-4 border rounded-md space-y-2">
                                <Label>Modular Overlay Image (Male)</Label>
                                <Input type="file" onChange={e => handleSingleImageUpload(e.target.files?.[0] || null, 'modularImageUrlMale')} disabled={uploadingSlot === 'modularImageUrlMale'} />
                                {uploadingSlot === 'modularImageUrlMale' && <Loader2 className="animate-spin" />}
                                {formData.modularImageUrlMale && <NextImage src={formData.modularImageUrlMale} alt="Modular Male" width={80} height={80} className="rounded-md border" />}
                            </div>
                            <div className="p-4 border rounded-md space-y-2">
                                <Label>Modular Overlay Image (Female)</Label>
                                <Input type="file" onChange={e => handleSingleImageUpload(e.target.files?.[0] || null, 'modularImageUrlFemale')} disabled={uploadingSlot === 'modularImageUrlFemale'} />
                                {uploadingSlot === 'modularImageUrlFemale' && <Loader2 className="animate-spin" />}
                                {formData.modularImageUrlFemale && <NextImage src={formData.modularImageUrlFemale} alt="Modular Female" width={80} height={80} className="rounded-md border" />}
                            </div>
                        </>
                    ) : needsSingleUploader ? (
                         <div className="p-4 border rounded-md space-y-2">
                            <Label>Modular Overlay Image</Label>
                            <Input type="file" onChange={e => handleSingleImageUpload(e.target.files?.[0] || null, 'modularImageUrl')} disabled={uploadingSlot === 'modularImageUrl'} />
                            {uploadingSlot === 'modularImageUrl' && <Loader2 className="animate-spin" />}
                            {formData.modularImageUrl && <NextImage src={formData.modularImageUrl} alt="Modular" width={80} height={80} className="rounded-md border" />}
                        </div>
                    ) : null}

                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <Label htmlFor="armor-slot">Slot</Label>
                             <Select value={formData.slot} onValueChange={(v) => handleInputChange('slot', v as ArmorSlot)} disabled={itemType === 'pet'}>
                                <SelectTrigger><SelectValue placeholder="Select..."/></SelectTrigger>
                                <SelectContent>
                                    {itemType === 'pet' ? (
                                        <SelectItem value="Pet">Pet</SelectItem>
                                    ) : (
                                        <>
                                            <SelectItem value="Helmet">Helmet</SelectItem>
                                            <SelectItem value="shoulders">Shoulders</SelectItem>
                                            <SelectItem value="chest">Chest</SelectItem>
                                            <SelectItem value="hands">Hands</SelectItem>
                                            <SelectItem value="legs">Legs</SelectItem>
                                            <SelectItem value="feet">Feet</SelectItem>
                                        </>
                                    )}
                                </SelectContent>
                            </Select>
                        </div>
                         <div className="space-y-2">
                            <Label htmlFor="class-req">Class</Label>
                            <Select value={formData.classRequirement} onValueChange={(v) => handleInputChange('classRequirement', v as ArmorClassRequirement)}>
                                <SelectTrigger><SelectValue placeholder="Select..."/></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="Any">Any</SelectItem><SelectItem value="Guardian">Guardian</SelectItem>
                                    <SelectItem value="Healer">Healer</SelectItem><SelectItem value="Mage">Mage</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                     <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <Label htmlFor="level-req">Level Req.</Label>
                            <Input id="level-req" type="number" value={formData.levelRequirement || ''} onChange={e => handleInputChange('levelRequirement', e.target.value)} />
                        </div>
                         <div className="space-y-2">
                            <Label htmlFor="gold-cost">Gold Cost</Label>
                            <Input id="gold-cost" type="number" value={formData.goldCost || ''} onChange={e => handleInputChange('goldCost', e.target.value)} />
                        </div>
                    </div>
                     <div className="flex items-center space-x-2 pt-4">
                        <Switch id="armor-published" checked={formData.isPublished} onCheckedChange={(checked) => handleInputChange('isPublished', checked)} />
                        <Label htmlFor="armor-published">Published to Students</Label>
                    </div>
                </div>
                </ScrollArea>
                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                    <Button onClick={handleSave} disabled={isSaving}>
                        {isSaving ? <Loader2 className="mr-2 animate-spin" /> : <Save className="mr-2" />}
                        Save
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}

const BaseBodyEditorDialog = ({ isOpen, onOpenChange, body, onSave }: {
    isOpen: boolean;
    onOpenChange: (isOpen: boolean) => void;
    body: Partial<BaseBody> | null;
    onSave: () => void;
}) => {
    const { toast } = useToast();
    const [formData, setFormData] = useState<Partial<BaseBody>>({});
    const [isSaving, setIsSaving] = useState(false);
    const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);

    useEffect(() => {
        if (isOpen) {
            setFormData(body || { name: '', imageUrl: '', thumbnailUrl: '', order: 0, gender: 'male' });
        }
    }, [isOpen, body]);

    const handleInputChange = (field: keyof BaseBody, value: any) => {
        setFormData(prev => ({...prev, [field]: value}));
    };

    const handleFileUpload = async (file: File | null, type: 'imageUrl' | 'thumbnailUrl') => {
        if (!file) return;
        setUploadingSlot(type);
        try {
            const storage = getStorage(app);
            const imageId = uuidv4();
            const storageRef = ref(storage, `base-bodies/${imageId}`);
            await uploadBytes(storageRef, file);
            const downloadUrl = await getDownloadURL(storageRef);
            
            handleInputChange(type, downloadUrl);
            toast({ title: `Image for ${type} uploaded.` });
        } catch (error) {
            toast({ variant: 'destructive', title: 'Upload Failed' });
        } finally {
            setUploadingSlot(null);
        }
    };

    const handleSave = async () => {
        if (!formData.name || !formData.imageUrl || !formData.thumbnailUrl) {
            toast({ variant: 'destructive', title: 'Missing Fields', description: 'Name, Image, and Thumbnail are required.'});
            return;
        }
        setIsSaving(true);
        try {
            const collectionRef = collection(db, 'baseBodies');
            if (formData.id) {
                const docRef = doc(collectionRef, formData.id);
                await updateDoc(docRef, formData);
            } else {
                await addDoc(collectionRef, formData);
            }
            toast({ title: `Base Body ${formData.id ? 'Updated' : 'Created'}`});
            onSave();
            onOpenChange(false);
        } catch (error) {
            toast({ variant: 'destructive', title: 'Save Failed' });
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{body ? 'Edit' : 'Create'} Base Body</DialogTitle>
                </DialogHeader>
                 <div className="grid gap-4 py-4">
                     <div className="space-y-2">
                        <Label htmlFor="body-name">Name</Label>
                        <Input id="body-name" value={formData.name || ''} onChange={e => handleInputChange('name', e.target.value)} />
                    </div>
                     <div className="space-y-2">
                        <Label htmlFor="body-order">Order</Label>
                        <Input id="body-order" type="number" value={formData.order || 0} onChange={e => handleInputChange('order', Number(e.target.value))} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="body-gender">Gender</Label>
                        <Select value={formData.gender || 'male'} onValueChange={(v) => handleInputChange('gender', v as 'male' | 'female')}>
                             <SelectTrigger><SelectValue /></SelectTrigger>
                             <SelectContent>
                                <SelectItem value="male">Male</SelectItem>
                                <SelectItem value="female">Female</SelectItem>
                             </SelectContent>
                        </Select>
                    </div>
                     <div className="p-4 border rounded-md space-y-2">
                        <Label>Full Image</Label>
                        <Input type="file" onChange={e => handleFileUpload(e.target.files?.[0] || null, 'imageUrl')} disabled={uploadingSlot === 'imageUrl'} />
                        {uploadingSlot === 'imageUrl' && <Loader2 className="animate-spin" />}
                        {formData.imageUrl && <NextImage src={formData.imageUrl} alt="Body" width={80} height={80} className="rounded-md border object-contain" />}
                    </div>
                    <div className="p-4 border rounded-md space-y-2">
                        <Label>Thumbnail Image</Label>
                        <Input type="file" onChange={e => handleFileUpload(e.target.files?.[0] || null, 'thumbnailUrl')} disabled={uploadingSlot === 'thumbnailUrl'} />
                        {uploadingSlot === 'thumbnailUrl' && <Loader2 className="animate-spin" />}
                        {formData.thumbnailUrl && <NextImage src={formData.thumbnailUrl} alt="Thumbnail" width={80} height={80} className="rounded-md border object-contain" />}
                    </div>
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                    <Button onClick={handleSave} disabled={isSaving}>
                        {isSaving ? <Loader2 className="mr-2 animate-spin" /> : <Save className="mr-2" />}
                        Save
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

const MonsterEditorDialog = ({ isOpen, onOpenChange, monster, onSave }: {
    isOpen: boolean;
    onOpenChange: (isOpen: boolean) => void;
    monster: Partial<Monster> | null;
    onSave: () => void;
}) => {
    const { toast } = useToast();
    const [formData, setFormData] = useState<Partial<Monster>>({});
    const [isSaving, setIsSaving] = useState(false);
    const [isUploading, setIsUploading] = useState(false);
    
    useEffect(() => {
        const defaultPowers = {
            healSelf: { isEnabled: false, value: 1, chance: 10 },
            damageHero: { isEnabled: false, value: 1, chance: 10 },
            increaseDamage: { isEnabled: false, value: 1, chance: 10 },
            decreaseVulnerability: { isEnabled: false, value: 1, chance: 10 },
        };
        if (isOpen) {
            const defaultData: Partial<Monster> = {
                name: '', 
                description: '', 
                imageUrl: '', 
                difficulty: 'Meadows', 
                baseDamage: 1, 
                maxHp: 10, 
                vulnerability: 10,
                powers: {
                    healSelf: { ...(defaultPowers.healSelf), ...(monster?.powers?.healSelf || {}) },
                    damageHero: { ...(defaultPowers.damageHero), ...(monster?.powers?.damageHero || {}) },
                    increaseDamage: { ...(defaultPowers.increaseDamage), ...(monster?.powers?.increaseDamage || {}) },
                    decreaseVulnerability: { ...(defaultPowers.decreaseVulnerability), ...(monster?.powers?.decreaseVulnerability || {}) },
                },
            };
            const monsterData = monster ? { ...defaultData, ...monster } : defaultData;
            setFormData(monsterData);
        }
    }, [isOpen, monster]);

    const handleInputChange = (field: keyof Monster, value: any) => {
        setFormData(prev => ({ ...prev, [field]: value }));
    };
    
    const handlePowerChange = (power: keyof NonNullable<Monster['powers']>, field: 'isEnabled' | 'value' | 'chance', value: any) => {
        setFormData(prev => ({
            ...prev,
            powers: {
                ...prev.powers,
                [power]: {
                    ...prev.powers?.[power],
                    [field]: value
                }
            }
        }));
    };

    const handleFileUpload = async (file: File | null) => {
        if (!file) return;
        setIsUploading(true);
        try {
            const storage = getStorage(app);
            const imageId = uuidv4();
            const storageRef = ref(storage, `monsters/${imageId}`);
            await uploadBytes(storageRef, file);
            const downloadUrl = await getDownloadURL(storageRef);
            handleInputChange('imageUrl', downloadUrl);
            toast({ title: "Image Uploaded" });
        } catch (error) {
            toast({ variant: 'destructive', title: 'Upload Failed' });
        } finally {
            setIsUploading(false);
        }
    };
    
    const handleSave = async () => {
        if (!formData.name || !formData.description || !formData.imageUrl) {
            toast({ variant: 'destructive', title: 'Missing Fields', description: 'Name, Description, and Image are required.' });
            return;
        }
        setIsSaving(true);
        try {
            const dataToSave = { ...formData };
            const result = dataToSave.id
                ? await updateMonster(dataToSave as Monster)
                : await addMonster(dataToSave as Omit<Monster, 'id' | 'createdAt'>);
            
            if (result.success) {
                toast({ title: `Monster ${dataToSave.id ? 'Updated' : 'Created'}` });
                onSave();
                onOpenChange(false);
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Save Failed', description: error.message });
        } finally {
            setIsSaving(false);
        }
    };
    
    const defaultPowers = {
        healSelf: { isEnabled: false, value: 1, chance: 10 },
        damageHero: { isEnabled: false, value: 1, chance: 10 },
        increaseDamage: { isEnabled: false, value: 1, chance: 10 },
        decreaseVulnerability: { isEnabled: false, value: 1, chance: 10 },
    };

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl">
                <DialogHeader>
                    <DialogTitle>{monster ? 'Edit' : 'Create'} Monster</DialogTitle>
                </DialogHeader>
                <ScrollArea className="max-h-[70vh] pr-4">
                    <div className="space-y-4 py-4">
                        <div className="space-y-2">
                            <Label htmlFor="monster-name">Name</Label>
                            <Input id="monster-name" value={formData.name || ''} onChange={e => handleInputChange('name', e.target.value)} />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="monster-description">Description (Fantasy Flair)</Label>
                            <Textarea id="monster-description" value={formData.description || ''} onChange={e => handleInputChange('description', e.target.value)} />
                        </div>

                        <div className="p-4 border rounded-md space-y-2">
                            <Label>Monster Image</Label>
                            <Input type="file" onChange={e => handleFileUpload(e.target.files?.[0] || null)} disabled={isUploading} />
                            {isUploading && <Loader2 className="animate-spin" />}
                            {formData.imageUrl && <NextImage src={formData.imageUrl} alt="Monster" width={100} height={100} className="rounded-md border object-contain" />}
                        </div>
                        
                        <div className="space-y-2">
                            <Label htmlFor="monster-difficulty">Difficulty</Label>
                            <Select value={formData.difficulty} onValueChange={(v) => handleInputChange('difficulty', v as MonsterDifficulty)}>
                                <SelectTrigger><SelectValue/></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="Meadows">Meadows (Easy)</SelectItem>
                                    <SelectItem value="Badlands">Badlands (Medium)</SelectItem>
                                    <SelectItem value="Mountains">Mountains (Hard)</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        
                        <div className="grid grid-cols-3 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="monster-maxHp">Max HP</Label>
                                <Input id="monster-maxHp" type="number" value={formData.maxHp || ''} onChange={e => handleInputChange('maxHp', Number(e.target.value))} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="monster-baseDamage">Base Damage</Label>
                                <Input id="monster-baseDamage" type="number" value={formData.baseDamage || ''} onChange={e => handleInputChange('baseDamage', Number(e.target.value))} />
                            </div>
                             <div className="space-y-2">
                                <Label htmlFor="monster-vulnerability">Vulnerability (%)</Label>
                                <Input id="monster-vulnerability" type="number" value={formData.vulnerability || ''} onChange={e => handleInputChange('vulnerability', Number(e.target.value))} />
                            </div>
                        </div>

                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2"><Wand2 /> Monster Powers</CardTitle>
                                <CardDescription>Configure special abilities that can trigger during patrols.</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                {Object.keys(defaultPowers).map(key => {
                                    const powerKey = key as keyof typeof defaultPowers;
                                    const powerData = formData.powers?.[powerKey];
                                    const powerName = powerKey.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase());
                                    return (
                                        <div key={powerKey} className="p-3 border rounded-md space-y-2">
                                            <div className="flex items-center justify-between">
                                                <Label htmlFor={`power-enabled-${powerKey}`} className="font-semibold">{powerName}</Label>
                                                <Switch id={`power-enabled-${powerKey}`} checked={powerData?.isEnabled ?? false} onCheckedChange={(checked) => handlePowerChange(powerKey, 'isEnabled', checked)} />
                                            </div>
                                            <div className="grid grid-cols-2 gap-4">
                                                <div className="space-y-1">
                                                    <Label htmlFor={`power-value-${powerKey}`}>Value (Xd3)</Label>
                                                    <Input id={`power-value-${powerKey}`} type="number" value={powerData?.value ?? 1} onChange={(e) => handlePowerChange(powerKey, 'value', Number(e.target.value))} />
                                                </div>
                                                 <div className="space-y-1">
                                                    <Label htmlFor={`power-chance-${powerKey}`}>Proc Chance (%)</Label>
                                                    <Input id={`power-chance-${powerKey}`} type="number" value={powerData?.chance ?? 10} onChange={(e) => handlePowerChange(powerKey, 'chance', Number(e.target.value))} />
                                                </div>
                                            </div>
                                        </div>
                                    )
                                })}
                            </CardContent>
                        </Card>

                    </div>
                </ScrollArea>
                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                    <Button onClick={handleSave} disabled={isSaving}>
                        {isSaving ? <Loader2 className="mr-2 animate-spin" /> : <Save className="mr-2" />}
                        Save Monster
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

const MonsterCard = ({ monster, onEdit, onDelete }: { monster: Monster, onEdit: (m: Monster) => void, onDelete: (m: Monster) => void }) => (
    <Card key={monster.id} className="p-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
            <NextImage src={monster.imageUrl || ''} alt={monster.name} width={40} height={40} className="bg-secondary rounded-md object-contain"/>
            <span className="font-semibold">{monster.name}</span>
        </div>
        <div className="flex gap-1">
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onEdit(monster)}><Edit className="h-4 w-4"/></Button>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onDelete(monster)}><Trash2 className="h-4 w-4 text-destructive"/></Button>
        </div>
    </Card>
);

// --- MAIN PAGE COMPONENT ---

export default function GlobalForgePage() {
    const router = useRouter();
    const { toast } = useToast();
    const [user, setUser] = useState<User | null>(null);
    const [allArmorPieces, setAllArmorPieces] = useState<ArmorPiece[]>([]);
    const [baseBodies, setBaseBodies] = useState<BaseBody[]>([]);
    const [monsters, setMonsters] = useState<Monster[]>([]);
    const [armorSets, setArmorSets] = useState<{id: string, name: string}[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    // Dialog state
    const [isArmorEditorOpen, setIsArmorEditorOpen] = useState(false);
    const [editingArmor, setEditingArmor] = useState<Partial<ArmorPiece> | null>(null);
    const [armorToDelete, setArmorToDelete] = useState<ArmorPiece | null>(null);
    const [isDeletingArmor, setIsDeletingArmor] = useState(false);
    const [itemTypeToEdit, setItemTypeToEdit] = useState<'armor' | 'pet'>('armor');
    
    // Set Creator/Manager Dialogs
    const [isSetCreatorOpen, setIsSetCreatorOpen] = useState(false);
    const [isSetManagerOpen, setIsSetManagerOpen] = useState(false);

    // Base Body Dialog state
    const [isBodyEditorOpen, setIsBodyEditorOpen] = useState(false);
    const [editingBody, setEditingBody] = useState<Partial<BaseBody> | null>(null);
    const [bodyToDelete, setBodyToDelete] = useState<BaseBody | null>(null);
    const [isDeletingBody, setIsDeletingBody] = useState(false);
    
    // Monster Dialog state
    const [isMonsterEditorOpen, setIsMonsterEditorOpen] = useState(false);
    const [editingMonster, setEditingMonster] = useState<Partial<Monster> | null>(null);
    const [monsterToDelete, setMonsterToDelete] = useState<Monster | null>(null);
    const [isDeletingMonster, setIsDeletingMonster] = useState(false);
    
    // Hairstyle Thumbnail Dialog state
    const [isHairstyleEditorOpen, setIsHairstyleEditorOpen] = useState(false);
    const [editingHairstyle, setEditingHairstyle] = useState<Partial<ArmorPiece> | null>(null);
    
    // Filter State
    const [filterSet, setFilterSet] = useState('all');

    const armorPieces = useMemo(() => allArmorPieces.filter(p => p.slot !== 'Pet' && p.slot !== 'Hairstyle').sort((a,b) => (a.levelRequirement || 0) - (b.levelRequirement || 0)), [allArmorPieces]);
    const petPieces = useMemo(() => allArmorPieces.filter(p => p.slot === 'Pet').sort((a,b) => (a.levelRequirement || 0) - (b.levelRequirement || 0)), [allArmorPieces]);
    const hairstyles = useMemo(() => allArmorPieces.filter(p => p.slot === 'Hairstyle').sort((a,b) => a.name.localeCompare(b.name)), [allArmorPieces]);

    const meadowsMonsters = useMemo(() => monsters.filter(m => m.difficulty === 'Meadows').sort((a,b) => a.name.localeCompare(b.name)), [monsters]);
    const badlandsMonsters = useMemo(() => monsters.filter(m => m.difficulty === 'Badlands').sort((a,b) => a.name.localeCompare(b.name)), [monsters]);
    const mountainsMonsters = useMemo(() => monsters.filter(m => m.difficulty === 'Mountains').sort((a,b) => a.name.localeCompare(b.name)), [monsters]);

    const existingSetNames = useMemo(() => {
        return armorSets.map(s => s.name).sort((a, b) => a.localeCompare(b));
    }, [armorSets]);
    
    const uniqueSetNames = useMemo(() => {
       const names = new Set(armorPieces.map(p => p.setName).filter(Boolean));
       return Array.from(names).sort();
    }, [armorPieces]);

    const filteredArmorPieces = useMemo(() => {
        if (filterSet === 'all') return armorPieces;
        if (filterSet === 'none') return armorPieces.filter(p => !p.setName);
        return armorPieces.filter(p => p.setName === filterSet);
    }, [filterSet, armorPieces]);


    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                const adminRef = doc(db, 'admins', currentUser.uid);
                const adminSnap = await getDoc(adminRef);
                if (adminSnap.exists()) {
                    setUser(currentUser);
                } else {
                    router.push('/teacher/dashboard');
                }
            } else {
                router.push('/teacher/login');
            }
        });
        return () => unsubscribe();
    }, [router]);
    
    useEffect(() => {
        if (!user) return;
        
        const createSnapshotListener = (collectionName: string, setter: Function, sortField?: string) => {
            const queryRef = sortField 
                ? query(collection(db, collectionName), orderBy(sortField))
                : collection(db, collectionName);
            return onSnapshot(queryRef, (snapshot) => {
                setter(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
            });
        };

        const unsubArmor = createSnapshotListener('armorPieces', setAllArmorPieces);
        const unsubBaseBodies = createSnapshotListener('baseBodies', setBaseBodies, 'order');
        const unsubSets = createSnapshotListener('armorSets', setArmorSets, 'name');
        const unsubMonsters = createSnapshotListener('monsters', setMonsters, 'name');

        setIsLoading(false);

        return () => {
            unsubArmor();
            unsubBaseBodies();
            unsubSets();
            unsubMonsters();
        };
    }, [user]);
    
    // --- Armor/Pet Functions ---
    const handleNewArmor = (itemType: 'armor' | 'pet' = 'armor') => { 
        setEditingArmor(null);
        setItemTypeToEdit(itemType);
        setIsArmorEditorOpen(true); 
    };
    const handleEditArmor = (armor: ArmorPiece) => { 
        setItemTypeToEdit(armor.slot === 'Pet' ? 'pet' : 'armor');
        setEditingArmor(armor); 
        setIsArmorEditorOpen(true); 
    };

    const handleNewHairstyle = () => {
        setEditingHairstyle(null);
        setIsHairstyleEditorOpen(true);
    };

    const handleEditHairstyle = (hairstyle: ArmorPiece) => {
        setEditingHairstyle(hairstyle);
        setIsHairstyleEditorOpen(true);
    };

    const handleDeleteArmor = async () => {
        if (!armorToDelete) return;
        setIsDeletingArmor(true);
        try {
            const result = await deleteArmorPiece(armorToDelete.id);
            if (result.success) {
                toast({ title: `${armorToDelete.slot === 'Pet' ? 'Pet' : 'Item'} Deleted` });
                setArmorToDelete(null);
            } else { throw new Error(result.error); }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Delete Failed', description: error.message });
        } finally {
            setIsDeletingArmor(false);
        }
    };

    // --- Base Body Functions ---
    const handleNewBody = () => { setEditingBody(null); setIsBodyEditorOpen(true); };
    const handleEditBody = (body: BaseBody) => { setEditingBody(body); setIsBodyEditorOpen(true); };
    const handleDeleteBody = async () => {
        if (!bodyToDelete) return;
        setIsDeletingBody(true);
        try {
            await deleteDoc(doc(db, 'baseBodies', bodyToDelete.id));
            toast({ title: 'Base Body Deleted' });
            setBodyToDelete(null);
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Delete Failed', description: error.message });
        } finally {
            setIsDeletingBody(false);
        }
    };
    
    // --- Monster Functions ---
    const handleNewMonster = () => { setEditingMonster(null); setIsMonsterEditorOpen(true); };
    const handleEditMonster = (monster: Monster) => { setEditingMonster(monster); setIsMonsterEditorOpen(true); };
    const handleDeleteMonster = async () => {
        if (!monsterToDelete) return;
        setIsDeletingMonster(true);
        try {
            const result = await deleteMonster(monsterToDelete.id);
            if (result.success) {
                toast({ title: 'Monster Deleted' });
                setMonsterToDelete(null);
            } else { throw new Error(result.error); }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Delete Failed', description: error.message });
        } finally {
            setIsDeletingMonster(false);
        }
    };


    return (
        <>
            {user && <ArmorEditorDialog 
                isOpen={isArmorEditorOpen}
                onOpenChange={setIsArmorEditorOpen}
                armor={editingArmor}
                onSave={() => { /* Real-time listener will update UI */}}
                existingSetNames={existingSetNames}
                itemType={itemTypeToEdit}
            />}
             {user && <HairstyleEditorDialog 
                isOpen={isHairstyleEditorOpen}
                onOpenChange={setIsHairstyleEditorOpen}
                hairstyle={editingHairstyle}
                onSave={() => {}}
                existingSetNames={existingSetNames}
            />}
            {user && <MonsterEditorDialog
                isOpen={isMonsterEditorOpen}
                onOpenChange={setIsMonsterEditorOpen}
                monster={editingMonster}
                onSave={() => { /* Real-time listener will update UI */ }}
            />}
            {user && <SetCreatorDialog
                isOpen={isSetCreatorOpen}
                onOpenChange={setIsSetCreatorOpen}
                onSetCreated={() => { /* Listener will update */}}
            />}
            {user && <ManageSetsDialog 
                isOpen={isSetManagerOpen}
                onOpenChange={setIsSetManagerOpen}
                armorSets={armorSets}
            />}
             {user && <BaseBodyEditorDialog 
                isOpen={isBodyEditorOpen}
                onOpenChange={setIsBodyEditorOpen}
                body={editingBody}
                onSave={() => { /* Listener will update UI */}}
            />}
            <AlertDialog open={!!armorToDelete} onOpenChange={() => setArmorToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader><AlertDialogTitle>Delete {armorToDelete?.name}?</AlertDialogTitle></AlertDialogHeader>
                    <AlertDialogDescription>This will permanently remove this item from the database. This cannot be undone.</AlertDialogDescription>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDeleteArmor} disabled={isDeletingArmor} className="bg-destructive hover:bg-destructive/90">
                            {isDeletingArmor && <Loader2 className="animate-spin mr-2" />} Delete
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
            <AlertDialog open={!!bodyToDelete} onOpenChange={() => setBodyToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader><AlertDialogTitle>Delete {bodyToDelete?.name}?</AlertDialogTitle></AlertDialogHeader>
                    <AlertDialogDescription>This will permanently remove this base body. This cannot be undone.</AlertDialogDescription>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDeleteBody} disabled={isDeletingBody} className="bg-destructive hover:bg-destructive/90">
                            {isDeletingBody && <Loader2 className="animate-spin mr-2" />} Delete
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
             <AlertDialog open={!!monsterToDelete} onOpenChange={() => setMonsterToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader><AlertDialogTitle>Delete {monsterToDelete?.name}?</AlertDialogTitle></AlertDialogHeader>
                    <AlertDialogDescription>This will permanently remove this monster from the database. This action cannot be undone.</AlertDialogDescription>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDeleteMonster} disabled={isDeletingMonster} className="bg-destructive hover:bg-destructive/90">
                            {isDeletingMonster && <Loader2 className="animate-spin mr-2" />} Delete
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <div className="flex min-h-screen w-full flex-col bg-muted/40">
                <TeacherHeader />
                <main className="flex-1 p-4 md:p-6 lg:p-8">
                    <div className="w-full max-w-7xl mx-auto space-y-6">
                        <Button variant="outline" onClick={() => router.push('/admin/dashboard')}>
                            <ArrowLeft className="mr-2 h-4 w-4" />
                            Back to Admin Dashboard
                        </Button>
                         <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                            <div className="space-y-6">
                                <Card>
                                    <CardHeader className="flex-row justify-between items-start">
                                        <div>
                                            <CardTitle className="flex items-center gap-2"><Box className="text-blue-500"/> Base Body Management</CardTitle>
                                            <CardDescription>Manage the base models for characters.</CardDescription>
                                        </div>
                                        <Button size="sm" onClick={handleNewBody}><PlusCircle className="mr-2 h-4 w-4" /> Create Body</Button>
                                    </CardHeader>
                                    <CardContent>
                                        <ScrollArea className="h-[30vh]">
                                        {isLoading ? (
                                            <Skeleton className="h-full" />
                                        ) : baseBodies.length === 0 ? (
                                            <p className="text-center text-muted-foreground py-10">No base bodies created yet.</p>
                                        ) : (
                                             <div className="space-y-2">
                                                {baseBodies.map(body => (
                                                    <Card key={body.id} className="p-2 flex items-center justify-between">
                                                        <div className="flex items-center gap-2">
                                                            <NextImage src={body.thumbnailUrl || ''} alt={body.name} width={40} height={40} className="bg-secondary rounded-md object-contain"/>
                                                            <span className="font-semibold">{body.name}</span>
                                                            <span className="text-xs text-muted-foreground capitalize">({body.gender || 'N/A'})</span>
                                                        </div>
                                                        <div className="flex gap-1">
                                                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleEditBody(body)}><Edit className="h-4 w-4"/></Button>
                                                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setBodyToDelete(body)}><Trash2 className="h-4 w-4 text-destructive"/></Button>
                                                        </div>
                                                    </Card>
                                                ))}
                                            </div>
                                        )}
                                        </ScrollArea>
                                    </CardContent>
                                </Card>
                                <Card>
                                    <CardHeader className="flex-row justify-between items-start">
                                        <div>
                                            <CardTitle className="flex items-center gap-2"><Scissors className="text-pink-500"/> Hairstyle Management</CardTitle>
                                            <CardDescription>Create new hairstyles and manage their colors.</CardDescription>
                                        </div>
                                        <Button size="sm" onClick={handleNewHairstyle}><PlusCircle className="mr-2 h-4 w-4" /> New Hairstyle</Button>
                                    </CardHeader>
                                     <CardContent>
                                        <ScrollArea className="h-[48vh]">
                                        {isLoading ? (
                                            <Skeleton className="h-full" />
                                        ) : hairstyles.length === 0 ? (
                                            <p className="text-center text-muted-foreground py-10">No hairstyles created yet.</p>
                                        ) : (
                                             <div className="space-y-2">
                                                {hairstyles.map(hairstyle => (
                                                    <Card key={hairstyle.id} className="p-2 flex items-center justify-between">
                                                        <div className="flex items-center gap-2">
                                                            <NextImage src={hairstyle.thumbnailUrl || hairstyle.imageUrl || ''} alt={hairstyle.name} width={40} height={40} className="bg-secondary rounded-md object-contain"/>
                                                            <span className="font-semibold">{hairstyle.name}</span>
                                                        </div>
                                                        <div className="flex gap-1">
                                                            <Button variant="ghost" size="sm" className="h-7" onClick={() => handleEditHairstyle(hairstyle)}><Edit className="mr-2 h-4 w-4"/> Edit</Button>
                                                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setArmorToDelete(hairstyle)}><Trash2 className="h-4 w-4 text-destructive"/></Button>
                                                        </div>
                                                    </Card>
                                                ))}
                                            </div>
                                        )}
                                        </ScrollArea>
                                    </CardContent>
                                </Card>
                                 <Card>
                                    <CardHeader className="flex-row justify-between items-start">
                                        <div>
                                            <CardTitle className="flex items-center gap-2"><Dna className="text-red-500"/> Monster Management</CardTitle>
                                            <CardDescription>Create and manage monsters for Patrols.</CardDescription>
                                        </div>
                                        <Button size="sm" onClick={handleNewMonster}><PlusCircle className="mr-2 h-4 w-4" /> New Monster</Button>
                                    </CardHeader>
                                    <CardContent>
                                        {isLoading ? (
                                            <Skeleton className="h-[30vh]" />
                                        ) : (
                                            <Tabs defaultValue="meadows">
                                                <TabsList className="grid w-full grid-cols-3">
                                                    <TabsTrigger value="meadows">Meadows ({meadowsMonsters.length})</TabsTrigger>
                                                    <TabsTrigger value="badlands">Badlands ({badlandsMonsters.length})</TabsTrigger>
                                                    <TabsTrigger value="mountains">Mountains ({mountainsMonsters.length})</TabsTrigger>
                                                </TabsList>
                                                <TabsContent value="meadows" className="mt-4">
                                                    <ScrollArea className="h-[30vh]">
                                                        {meadowsMonsters.length === 0 ? (
                                                            <p className="text-center text-muted-foreground py-10">No Meadows monsters created.</p>
                                                        ) : (
                                                            <div className="space-y-2">
                                                                {meadowsMonsters.map(monster => (
                                                                    <MonsterCard key={monster.id} monster={monster} onEdit={handleEditMonster} onDelete={setMonsterToDelete} />
                                                                ))}
                                                            </div>
                                                        )}
                                                    </ScrollArea>
                                                </TabsContent>
                                                <TabsContent value="badlands" className="mt-4">
                                                    <ScrollArea className="h-[30vh]">
                                                        {badlandsMonsters.length === 0 ? (
                                                            <p className="text-center text-muted-foreground py-10">No Badlands monsters created.</p>
                                                        ) : (
                                                            <div className="space-y-2">
                                                                {badlandsMonsters.map(monster => (
                                                                    <MonsterCard key={monster.id} monster={monster} onEdit={handleEditMonster} onDelete={setMonsterToDelete} />
                                                                ))}
                                                            </div>
                                                        )}
                                                    </ScrollArea>
                                                </TabsContent>
                                                <TabsContent value="mountains" className="mt-4">
                                                    <ScrollArea className="h-[30vh]">
                                                        {mountainsMonsters.length === 0 ? (
                                                            <p className="text-center text-muted-foreground py-10">No Mountains monsters created.</p>
                                                        ) : (
                                                            <div className="space-y-2">
                                                                {mountainsMonsters.map(monster => (
                                                                    <MonsterCard key={monster.id} monster={monster} onEdit={handleEditMonster} onDelete={setMonsterToDelete} />
                                                                ))}
                                                            </div>
                                                        )}
                                                    </ScrollArea>
                                                </TabsContent>
                                            </Tabs>
                                        )}
                                    </CardContent>
                                </Card>
                            </div>
                            <div className="lg:col-span-1 space-y-6">
                               <Card>
                                    <CardHeader>
                                        <div className="flex-row justify-between items-start">
                                            <CardTitle className="flex items-center gap-2"><Diamond className="text-primary"/> Armor Management</CardTitle>
                                            <CardDescription>Manage all armor and helmets available in the game.</CardDescription>
                                        </div>
                                         <div className="flex flex-wrap gap-2 items-center pt-4">
                                            <Select value={filterSet} onValueChange={setFilterSet}>
                                                <SelectTrigger className="w-full md:w-[180px]">
                                                    <SelectValue placeholder="Filter by set..." />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="all">All Sets</SelectItem>
                                                    <SelectItem value="none">No Set</SelectItem>
                                                    {uniqueSetNames.map(name => (
                                                        <SelectItem key={name} value={name}>{name}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                            <div className="flex-grow flex gap-2">
                                                <Button onClick={() => setIsSetCreatorOpen(true)} variant="secondary" size="sm"><PlusCircle className="mr-2 h-4 w-4" /> New Set</Button>
                                                <Button onClick={() => setIsSetManagerOpen(true)} variant="outline" size="sm">Manage Sets</Button>
                                            </div>
                                            <Button onClick={() => handleNewArmor('armor')} size="sm"><PlusCircle className="mr-2 h-4 w-4" /> New Item</Button>
                                        </div>
                                    </CardHeader>
                                    <CardContent>
                                        <ScrollArea className="h-[96vh]">
                                        {isLoading ? (
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                <Skeleton className="h-64" /> <Skeleton className="h-64" />
                                            </div>
                                        ) : filteredArmorPieces.length === 0 ? (
                                            <p className="text-center text-muted-foreground py-10">The forge is empty. Create your first armor piece!</p>
                                        ) : (
                                            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-2 gap-4">
                                                {filteredArmorPieces.map(piece => (
                                                    <Card key={piece.id} className="flex flex-col relative">
                                                        <div className="absolute top-2 left-2 z-10">
                                                            {piece.isPublished ? (
                                                                <div className="flex items-center gap-1 bg-green-100 text-green-800 text-xs font-semibold px-2 py-1 rounded-full border border-green-300">
                                                                    <Eye className="h-3 w-3" />
                                                                    Published
                                                                </div>
                                                            ) : (
                                                                <div className="flex items-center gap-1 bg-gray-100 text-gray-800 text-xs font-semibold px-2 py-1 rounded-full border border-gray-300">
                                                                    <EyeOff className="h-3 w-3" />
                                                                    Hidden
                                                                </div>
                                                            )}
                                                        </div>
                                                        <CardHeader className="items-center">
                                                            <div className="w-24 h-24 relative bg-secondary rounded-md">
                                                                <NextImage src={piece.thumbnailUrl || piece.imageUrl || ''} alt={piece.name} fill className="object-contain p-1" />
                                                            </div>
                                                        </CardHeader>
                                                        <CardContent className="flex-grow text-center space-y-1">
                                                            <p className="font-bold">{piece.name}</p>
                                                            {piece.setName && <p className="text-xs font-semibold text-primary">{piece.setName}</p>}
                                                            <p className="text-sm text-muted-foreground">{piece.classRequirement} - {piece.slot}</p>
                                                            <p className="text-sm">Lvl {piece.levelRequirement} / {piece.goldCost}g</p>
                                                        </CardContent>
                                                        <CardFooter className="p-2 flex gap-1">
                                                            <Button variant="outline" size="sm" className="flex-1" onClick={() => handleEditArmor(piece)}><Edit className="mr-1 h-3 w-3" /> Edit</Button>
                                                            <Button variant="destructive" size="sm" onClick={() => setArmorToDelete(piece)}><Trash2 className="h-3 w-3" /></Button>
                                                        </CardFooter>
                                                    </Card>
                                                ))}
                                            </div>
                                        )}
                                        </ScrollArea>
                                    </CardContent>
                                </Card>
                                <Card>
                                    <CardHeader className="flex-row justify-between items-start">
                                        <div>
                                            <CardTitle className="flex items-center gap-2"><Diamond className="text-purple-500"/> Pet Management</CardTitle>
                                            <CardDescription>Manage all companion pets available in the game.</CardDescription>
                                        </div>
                                        <Button onClick={() => handleNewArmor('pet')} size="sm"><PlusCircle className="mr-2 h-4 w-4" /> New Pet</Button>
                                    </CardHeader>
                                    <CardContent>
                                        <ScrollArea className="h-[48vh]">
                                        {isLoading ? (
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                <Skeleton className="h-64" /> <Skeleton className="h-64" />
                                            </div>
                                        ) : petPieces.length === 0 ? (
                                            <p className="text-center text-muted-foreground py-10">No pets have been created yet.</p>
                                        ) : (
                                            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-2 gap-4">
                                                {petPieces.map(piece => (
                                                    <Card key={piece.id} className="flex flex-col relative">
                                                         <div className="absolute top-2 left-2 z-10">
                                                            {piece.isPublished ? (
                                                                <div className="flex items-center gap-1 bg-green-100 text-green-800 text-xs font-semibold px-2 py-1 rounded-full border border-green-300">
                                                                    <Eye className="h-3 w-3" />
                                                                    Published
                                                                </div>
                                                            ) : (
                                                                <div className="flex items-center gap-1 bg-gray-100 text-gray-800 text-xs font-semibold px-2 py-1 rounded-full border border-gray-300">
                                                                    <EyeOff className="h-3 w-3" />
                                                                    Hidden
                                                                </div>
                                                            )}
                                                        </div>
                                                        <CardHeader className="items-center">
                                                            <div className="w-24 h-24 relative bg-secondary rounded-md">
                                                                <NextImage src={piece.thumbnailUrl || piece.imageUrl || ''} alt={piece.name} fill className="object-contain p-1" />
                                                            </div>
                                                        </CardHeader>
                                                        <CardContent className="flex-grow text-center space-y-1">
                                                            <p className="font-bold">{piece.name}</p>
                                                            <p className="text-sm">Lvl {piece.levelRequirement} / {piece.goldCost}g</p>
                                                        </CardContent>
                                                        <CardFooter className="p-2 flex gap-1">
                                                            <Button variant="outline" size="sm" className="flex-1" onClick={() => handleEditArmor(piece)}><Edit className="mr-1 h-3 w-3" /> Edit</Button>
                                                            <Button variant="destructive" size="sm" onClick={() => setArmorToDelete(piece)}><Trash2 className="h-3 w-3" /></Button>
                                                        </CardFooter>
                                                    </Card>
                                                ))}
                                            </div>
                                        )}
                                        </ScrollArea>
                                    </CardContent>
                                </Card>
                            </div>
                        </div>
                    </div>
                </main>
            </div>
        </>
    )
}
