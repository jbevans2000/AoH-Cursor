
'use client';

import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Send } from 'lucide-react';
import { Company } from '@/lib/data';
import { sendInstantBroadcast } from '@/ai/flows/send-instant-broadcast';

interface InstantBroadcastDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  teacherUid: string;
  companies: Company[];
  activeGuildId: string;
}

export function InstantBroadcastDialog({
  isOpen,
  onOpenChange,
  teacherUid,
  companies,
  activeGuildId,
}: InstantBroadcastDialogProps) {
  const { toast } = useToast();
  const [step, setStep] = useState(1);
  const [selectedCompanyIds, setSelectedCompanyIds] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [isSending, setIsSending] = useState(false);

  const relevantCompanies = companies.filter(c => (c.guildId || 'primary') === activeGuildId);

  useEffect(() => {
    if (!isOpen) {
      // Reset state when dialog is closed
      setStep(1);
      setSelectedCompanyIds([]);
      setMessage('');
    }
  }, [isOpen]);

  const handleNext = () => {
    if (selectedCompanyIds.length === 0) {
      toast({
        variant: 'destructive',
        title: 'No Recipients Selected',
        description: 'Please select at least one company or "All Companies".',
      });
      return;
    }
    setStep(2);
  };

  const handleSend = async () => {
    if (!message.trim()) {
      toast({ variant: 'destructive', title: 'Empty Message', description: 'Please enter a message to broadcast.' });
      return;
    }
    setIsSending(true);
    try {
      const result = await sendInstantBroadcast({
        teacherUid,
        message,
        targetCompanyIds: selectedCompanyIds.includes('all') ? ['all'] : selectedCompanyIds,
        guildId: activeGuildId,
      });

      if (result.success) {
        toast({ title: 'Broadcast Sent!', description: 'Your message is being delivered to students.' });
        onOpenChange(false);
      } else {
        throw new Error(result.error || 'An unknown error occurred.');
      }
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Failed to Send', description: error.message });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent>
        {step === 1 && (
          <>
            <DialogHeader>
              <DialogTitle>Step 1: Select Recipients</DialogTitle>
              <DialogDescription>Choose which companies in the current guild should receive this broadcast.</DialogDescription>
            </DialogHeader>
            <div className="py-4 space-y-2 max-h-60 overflow-y-auto">
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="all-companies"
                  checked={selectedCompanyIds.includes('all')}
                  onCheckedChange={(checked) => setSelectedCompanyIds(checked ? ['all'] : [])}
                />
                <Label htmlFor="all-companies">All Companies</Label>
              </div>
              {relevantCompanies.map((company) => (
                <div key={company.id} className="flex items-center space-x-2">
                  <Checkbox
                    id={`company-${company.id}`}
                    checked={selectedCompanyIds.includes(company.id)}
                    onCheckedChange={(checked) =>
                      setSelectedCompanyIds((prev) =>
                        checked
                          ? [...prev.filter((id) => id !== 'all'), company.id]
                          : prev.filter((id) => id !== company.id)
                      )
                    }
                    disabled={selectedCompanyIds.includes('all')}
                  />
                  <Label htmlFor={`company-${company.id}`}>{company.name}</Label>
                </div>
              ))}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button onClick={handleNext}>Next</Button>
            </DialogFooter>
          </>
        )}

        {step === 2 && (
          <>
            <DialogHeader>
              <DialogTitle>Step 2: Compose Your Message</DialogTitle>
              <DialogDescription>This message will appear as a pop-up for all targeted students who are currently online.</DialogDescription>
            </DialogHeader>
            <div className="py-4">
              <Textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Type your instant broadcast message here..."
                rows={6}
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setStep(1)}>Back</Button>
              <Button onClick={handleSend} disabled={isSending}>
                {isSending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                Send Broadcast
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
