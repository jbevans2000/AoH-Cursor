
'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { signOut } from 'firebase/auth';
import { auth } from '@/lib/firebase';

export default function TeacherAccountDeactivatedPage() {
    const router = useRouter();

    const handleLogout = async () => {
        await signOut(auth);
        router.push('/');
    };

    return (
        <div 
            className="flex items-center justify-center min-h-screen bg-background p-4 sm:p-6 lg:p-8"
            style={{
                backgroundImage: `url('https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Web%20Backgrounds%2FImage_fx%20(3).png?alt=media&token=9b16bf3c-a4ec-4d15-932a-06c97407d35b')`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                backgroundRepeat: 'no-repeat',
            }}
        >
            <Card className="w-full max-w-2xl bg-purple-100/90 backdrop-blur-sm text-center border-purple-300 shadow-2xl">
                <CardHeader>
                    <CardTitle className="text-4xl font-headline text-black">Beta Test Concluded</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                    <p className="text-lg text-black font-semibold">
                        The Academy of Heroes thanks you for Participating in Our BETA TEST! Do not fear, your Guild still exists....it is just dormant! If you are interested in continuing your adventures at the Academy, please send a raven to support@academy-heroes.com! We thank you for journeying with us!
                    </p>
                     <Button variant="secondary" onClick={handleLogout} className="mt-6 bg-black text-white hover:bg-black/80">
                        <LogOut className="mr-2 h-4 w-4" />
                        Return to Home
                    </Button>
                </CardContent>
            </Card>
        </div>
    );
}
