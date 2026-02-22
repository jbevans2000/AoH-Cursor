
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { School, Loader2, KeyRound, Mail, ArrowLeft } from 'lucide-react';
import { signInWithEmailAndPassword, sendPasswordResetEmail, signOut } from 'firebase/auth';
import { auth, db } from '@/lib/firebase';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';
import { doc, getDoc } from 'firebase/firestore';
import { getGlobalSettings } from '@/ai/flows/manage-settings';
import { getMasterAdminUid } from '@/lib/master-admin';

export default function TeacherLoginPage() {
  const [isLoading, setIsLoading] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const router = useRouter();
  const { toast } = useToast();

  const handleLogin = async () => {
    if (!email || !password) {
        toast({
            variant: 'destructive',
            title: 'Missing Fields',
            description: 'Please enter both your email and password.',
        });
        return;
    }
    setIsLoading(true);
    try {
        const userCredential = await signInWithEmailAndPassword(auth, email, password);
        const user = userCredential.user;

        if (user.disabled) {
            await signOut(auth);
            router.push('/teacher/account-deactivated');
            return;
        }
        
        // POST-LOGIN MAINTENANCE CHECK
        const settings = await getGlobalSettings();
        const adminRef = doc(db, 'admins', user.uid);
        const adminSnap = await getDoc(adminRef);

        // Always allow the master admin to log in
        const masterAdminUid = getMasterAdminUid();
        if (settings.isMaintenanceModeOn && user.uid !== masterAdminUid && !(settings.maintenanceWhitelist || []).includes(user.uid)) {
            await signOut(auth); // Sign out the non-whitelisted user
            throw new Error('MAINTENANCE_MODE');
        }

        // Fetch teacher document to check for legacy status
        const teacherDocRef = doc(db, 'teachers', user.uid);
        const teacherDocSnap = await getDoc(teacherDocRef);

        const isLegacyAccount = teacherDocSnap.exists() && teacherDocSnap.data().isLegacyAccount === true;

        if (!user.emailVerified && !isLegacyAccount) {
            await signOut(auth); // Sign out unverified user
            toast({
                variant: 'destructive',
                title: 'Email Not Verified',
                description: 'You must verify your email address before you can log in. Please check your inbox for the verification link.',
                duration: 8000,
            });
            router.push('/teacher/verify-email');
            return;
        }

        if (adminSnap.exists()) {
            toast({
                title: 'Admin Login Successful!',
                description: 'Welcome, Master Administrator!',
            });
            router.push('/admin/dashboard');
        } else {
             toast({
                title: 'Login Successful!',
                description: 'Welcome back to the Academy of Heroes, Wise One!',
            });
            const teacherData = teacherDocSnap.exists() ? teacherDocSnap.data() : null;
            const route = teacherData?.isNewlyRegistered ? '/teacher/dashboard?new=true' : '/teacher/dashboard';
            router.push(route);
        }

    } catch (error: any) {
        console.error('Teacher login error:', error);
        if (error?.message === 'MAINTENANCE_MODE') {
            router.push('/maintenance');
            return;
        }
        if (error?.code === 'auth/user-disabled') {
            router.push('/teacher/account-deactivated');
            return;
        }
        let description = typeof error?.message === 'string' ? error.message : 'An unexpected error occurred. Please try again.';
        if (error?.code) {
            switch (error.code) {
                case 'auth/invalid-email':
                    description = 'The email address you entered is not valid. Please check the format.';
                    break;
                case 'auth/user-not-found':
                case 'auth/wrong-password':
                case 'auth/invalid-credential':
                    description = 'Invalid email or password. Please check your credentials and try again.';
                    break;
                case 'auth/network-request-failed':
                    description = 'Network error. Please check your internet connection.';
                    break;
                default:
                    if (description === 'An unexpected error occurred. Please try again.') {
                        description = `An error occurred: ${error.message || error.code}`;
                    }
            }
        }
        toast({
            variant: 'destructive',
            title: 'Authentication Failed',
            description,
        });
    } finally {
        setIsLoading(false);
    }
  };
  
  const handlePasswordReset = async () => {
    if (!email) {
        toast({
            variant: 'destructive',
            title: 'Email Required',
            description: 'Please enter your email address in the field above to receive a password reset link.',
        });
        return;
    }
    setIsResetting(true);
    try {
        await sendPasswordResetEmail(auth, email);
        toast({
            title: 'Password Reset Email Sent',
            description: `If an account exists for ${email}, a password reset link has been sent to it. Please check your inbox.`,
        });
    } catch (error: any) {
         console.error("Password reset error:", error);
         toast({
            variant: 'destructive',
            title: 'Reset Failed',
            description: 'Could not send password reset email. Please ensure the email address is correct.',
        });
    } finally {
        setIsResetting(false);
    }
  }

  return (
    <div 
        className="flex items-center justify-center min-h-screen bg-background p-4 sm:p-6 lg:p-8"
        style={{
          backgroundImage: `url('https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Web%20Backgrounds%2Fenvato-labs-ai-b2ed6807-b64f-48e1-9b8c-a2d0b719db78.jpg?alt=media&token=793c0484-06f3-49ab-9557-9ca0a9b0f6bf')`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
    >
      <div className="w-full max-w-md">

        <Card className="shadow-2xl bg-card/80 backdrop-blur-sm">
          <CardHeader className="text-center">
            <div className="flex justify-center mb-6">
                <School className="h-10 w-10 text-primary" />
            </div>
            <CardTitle className="text-3xl font-headline text-primary">
              Guild Leader's Login
            </CardTitle>
            <CardDescription>
              Please sign in to manage your classroom.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                handleLogin();
              }}
            >
              <div className="space-y-2">
                <Label htmlFor="email"><Mail className="inline-block mr-2 h-4 w-4" />Email</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="teacher@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={isLoading || isResetting}
                  autoComplete="email"
                />
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password"><KeyRound className="inline-block mr-2 h-4 w-4" />Password</Label>
                  <button type="button" onClick={handlePasswordReset} disabled={isResetting || isLoading} className="text-xs text-black hover:underline focus:outline-none">
                    Forgot your password?
                  </button>
                </div>
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={isLoading || isResetting}
                  autoComplete="current-password"
                />
              </div>
              <button
                type="submit"
                className="inline-flex h-10 w-full items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground ring-offset-background transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"
                disabled={isLoading || isResetting}
              >
                {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Login
              </button>
            </form>
            <div className="mt-4 text-center text-sm">
                Don't have an account?{' '}
                <Link href="/teacher/register" className="underline">
                    Register here
                </Link>
            </div>
          </CardContent>
          <CardFooter>
            <Button variant="outline" className="w-full" asChild>
                <Link href="/">
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Return to Home Page
                </Link>
            </Button>
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}
