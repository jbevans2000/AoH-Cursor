
'use client';

import { useRouter } from 'next/navigation';
import { TeacherHeader } from '@/components/teacher/teacher-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { ArrowLeft, CheckCircle, Star, Shield, Wand2, User, BookOpen, MessageSquare, Hammer, CreditCard } from 'lucide-react';
import Image from 'next/image';
import { cn } from '@/lib/utils';

const tiers = [
  {
    name: 'Squire’s License',
    price: '$7',
    priceAnnual: '$70',
    description: 'The perfect starting point to bring the core gamified experience to your classroom.',
    features: [
        '1 Guild (classroom)',
        'Up to 100 students',
        'Unlimited quest and chapter creation',
        'Unlimited boss battle creation',
        'Up to 5 active/saved boss battles',
        'Daily trainings for students',
        'Hall of Whispers class forum',
        'Full student avatar customization',
        'Limited Royal Library access (3 imports per month)',
    ],
    cta: 'Your Current Plan',
    isCurrent: true, 
  },
  {
    name: 'Journeyman’s License',
    price: '$10',
    priceAnnual: '$100',
    description: 'Unlock powerful AI tools and engaging new activities for multiple classes.',
    features: [
        'Everything in Squire, plus:',
        'Up to 3 Guilds',
        'Up to 200 students total',
        '1 Co-Teacher',
        'Up to 10 active/saved boss battles',
        'Full AI Content Generation',
        'Student-vs-student duels',
        'Patrols module with AI grading',
        'Fortune’s Wheel activity',
        'Shadow Marks & Meditation Chamber',
        'Guild Hall (live class chat)',
        'Instant broadcast announcements',
        'Full Royal Library access',
        'Advanced gameplay settings',
    ],
    cta: 'Upgrade to Journeyman',
    isCurrent: false,
    isPopular: true,
  },
  {
    name: 'Archmage License',
    price: '$15',
    priceAnnual: '$150',
    description: 'The ultimate package with advanced modules for the power-user teacher.',
    features: [
        'Everything in Journeyman, plus:',
        'Up to 5 Guilds',
        'Up to 500 students total',
        'Up to 3 Co-Teachers',
        'Special Missions module',
        'Company Management system',
        'Priority support',
        'Early access to new features',
    ],
    cta: 'Upgrade to Archmage',
    isCurrent: false,
  },
];

export default function BillingPage() {
  const router = useRouter();

  return (
    <div className="flex min-h-screen w-full flex-col bg-muted/40">
      <TeacherHeader />
      <main className="flex-1 p-4 md:p-6 lg:p-8">
        <div className="max-w-7xl mx-auto space-y-8">
            <Button variant="outline" onClick={() => router.push('/teacher/profile')}>
                <ArrowLeft className="mr-2 h-4 w-4" /> Back to Profile
            </Button>

            <div className="text-center">
                <h1 className="text-4xl font-bold font-headline">Plans & Pricing</h1>
                <p className="text-lg text-muted-foreground mt-2">Choose the path that best suits your adventure.</p>
            </div>

            <div className="relative w-full h-64 md:h-96 rounded-xl overflow-hidden shadow-2xl">
                 <Image 
                    src="https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Web%20Backgrounds%2FChatGPT%20Image%20Jan%2030%2C%202026%2C%2003_31_00%20PM.png?alt=media&token=34b505a5-6b1d-4047-855c-0e94a48c1634" 
                    alt="A treasure chest full of gold"
                    layout="fill"
                    objectFit="cover"
                />
                 <div className="absolute inset-0 bg-black/30" />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
                {tiers.map((tier) => (
                    <Card key={tier.name} className={cn("flex flex-col h-full", tier.isPopular && "border-primary border-2 shadow-primary/20")}>
                        <CardHeader className="text-center">
                            {tier.isPopular && <div className="text-sm font-bold text-primary">MOST POPULAR</div>}
                            <CardTitle className="text-2xl font-headline">{tier.name}</CardTitle>
                            <div className="flex items-baseline justify-center gap-1">
                                <span className="text-4xl font-bold">{tier.price}</span>
                                <span className="text-muted-foreground">/ month</span>
                            </div>
                            <p className="text-sm text-muted-foreground">or {tier.priceAnnual} per year (2 months free)</p>
                            <CardDescription className="pt-2">{tier.description}</CardDescription>
                        </CardHeader>
                        <CardContent className="flex-grow">
                            <ul className="space-y-3 text-sm">
                                {tier.features.map((feature, index) => (
                                    <li key={index} className="flex items-start">
                                        <CheckCircle className="h-5 w-5 text-green-500 mr-2 flex-shrink-0 mt-0.5" />
                                        <span>{feature}</span>
                                    </li>
                                ))}
                            </ul>
                        </CardContent>
                        <CardFooter>
                            <Button className="w-full" disabled={tier.isCurrent}>
                                {tier.cta}
                            </Button>
                        </CardFooter>
                    </Card>
                ))}
            </div>

            <Card className="mt-12">
                <CardHeader>
                    <CardTitle>Core Features Included in All Plans</CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-2 md:grid-cols-3 gap-4 text-center">
                    <div className="space-y-1">
                        <User className="mx-auto h-8 w-8 text-primary" />
                        <p className="font-semibold">Character creation and leveling</p>
                    </div>
                     <div className="space-y-1">
                        <BookOpen className="mx-auto h-8 w-8 text-primary" />
                        <p className="font-semibold">Unlimited quests and chapters</p>
                    </div>
                    <div className="space-y-1">
                        <Shield className="mx-auto h-8 w-8 text-primary" />
                        <p className="font-semibold">Narrative campaign system</p>
                    </div>
                     <div className="space-y-1">
                        <Wand2 className="mx-auto h-8 w-8 text-primary" />
                        <p className="font-semibold">Daily trainings (student practice)</p>
                    </div>
                     <div className="space-y-1">
                        <MessageSquare className="mx-auto h-8 w-8 text-primary" />
                        <p className="font-semibold">Hall of Whispers (class forum)</p>
                    </div>
                    <div className="space-y-1">
                        <Hammer className="mx-auto h-8 w-8 text-primary" />
                        <p className="font-semibold">Student avatar customization (The Forge)</p>
                    </div>
                </CardContent>
            </Card>

            <div className="text-center mt-8">
                 <h2 className="text-2xl font-bold">How Teachers Typically Upgrade</h2>
                <p className="text-muted-foreground mt-2 max-w-2xl mx-auto">
                    Start as a <span className="font-semibold text-primary">Squire</span> for daily engagement. Upgrade to a <span className="font-semibold text-primary">Journeyman</span> to save time with AI tools. Ascend to <span className="font-semibold text-primary">Archmage</span> when running multiple classes, teams, or competitive systems. Academy of Heroes grows with you.
                </p>
            </div>
        </div>
      </main>
    </div>
  );
}
