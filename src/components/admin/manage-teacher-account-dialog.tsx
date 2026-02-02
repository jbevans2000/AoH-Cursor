
'use client';

import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Mail, KeyRound } from 'lucide-react';
import { updateTeacherEmail, updateTeacherPassword } from '@/ai/flows/manage-teacher-account';

interface ManageAccountDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  teacher: { id: string; name: string; email: string } | null;
}

export function ManageAccountDialog({ isOpen, onOpenChange, teacher }: ManageAccountDialogProps) {
    const { toast } = useToast();
    const [activeTab, setActiveTab] = useState('email');

    // Email state
    const [newEmail, setNewEmail] = useState('');
    const [isSavingEmail, setIsSavingEmail] = useState(false);

    // Password state
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [isSavingPassword, setIsSavingPassword] = useState(false);

    const handleClose = () => {
        setNewEmail('');
        setNewPassword('');
        setConfirmPassword('');
        onOpenChange(false);
    }
    
    const handleEmailChange = async () => {
        if (!teacher || !newEmail) return;
        setIsSavingEmail(true);
        try {
            const result = await updateTeacherEmail({ teacherUid: teacher.id, newEmail });
            if (result.success) {
                toast({ title: 'Email Updated', description: result.message });
                handleClose();
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Update Failed', description: error.message });
        } finally {
            setIsSavingEmail(false);
        }
    }

    const handlePasswordChange = async () => {
        if (!teacher || !newPassword) return;
        if (newPassword !== confirmPassword) {
            toast({ variant: 'destructive', title: 'Error', description: 'Passwords do not match.' });
            return;
        }
        setIsSavingPassword(true);
        try {
            const result = await updateTeacherPassword({ teacherUid: teacher.id, newPassword });
            if (result.success) {
                toast({ title: 'Password Updated', description: result.message });
                handleClose();
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Update Failed', description: error.message });
        } finally {
            setIsSavingPassword(false);
        }
    }

    return (
        <Dialog open={isOpen} onOpenChange={handleClose}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Manage Account: {teacher?.name}</DialogTitle>
                    <DialogDescription>Update the login credentials for this teacher.</DialogDescription>
                </DialogHeader>
                 <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
                    <TabsList className="grid w-full grid-cols-2">
                        <TabsTrigger value="email">Change Email</TabsTrigger>
                        <TabsTrigger value="password">Change Password</TabsTrigger>
                    </TabsList>
                    <TabsContent value="email" className="space-y-4 py-4">
                        <div className="space-y-2">
                            <Label htmlFor="current-email">Current Email</Label>
                            <Input id="current-email" value={teacher?.email || ''} disabled />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="new-email">New Email</Label>
                            <Input id="new-email" type="email" value={newEmail} onChange={e => setNewEmail(e.target.value)} disabled={isSavingEmail} />
                        </div>
                        <DialogFooter>
                             <Button onClick={handleEmailChange} disabled={isSavingEmail || !newEmail}>
                                {isSavingEmail ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Mail className="mr-2 h-4 w-4" />}
                                Update Email
                            </Button>
                        </DialogFooter>
                    </TabsContent>
                    <TabsContent value="password" className="space-y-4 py-4">
                        <div className="space-y-2">
                            <Label htmlFor="new-password">New Password</Label>
                            <Input id="new-password" type="text" placeholder="Min. 6 characters" value={newPassword} onChange={e => setNewPassword(e.target.value)} disabled={isSavingPassword}/>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="confirm-password">Confirm New Password</Label>
                            <Input id="confirm-password" type="text" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} disabled={isSavingPassword}/>
                        </div>
                         <DialogFooter>
                            <Button onClick={handlePasswordChange} disabled={isSavingPassword || !newPassword || newPassword !== confirmPassword}>
                                {isSavingPassword ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <KeyRound className="mr-2 h-4 w-4" />}
                                Update Password
                            </Button>
                        </DialogFooter>
                    </TabsContent>
                </Tabs>
            </DialogContent>
        </Dialog>
    );
}
