'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { doc, getDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { StaticPage } from '@/lib/data';
import { sanitizeHtml } from '@/lib/sanitize';
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Printer } from 'lucide-react';
import Link from 'next/link';

export default function StaticViewerPage() {
    const params = useParams();
    const slug = params.slug as string;
    const [page, setPage] = useState<StaticPage | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [notFound, setNotFound] = useState(false);
    
    useEffect(() => {
        if (!slug) return;

        const fetchPage = async () => {
            setIsLoading(true);
            try {
                const pagesRef = collection(db, 'staticPages');
                const q = query(pagesRef, where('slug', '==', slug), where('isPublished', '==', true));
                const querySnapshot = await getDocs(q);

                if (querySnapshot.empty) {
                    setNotFound(true);
                } else {
                    const pageData = { id: querySnapshot.docs[0].id, ...querySnapshot.docs[0].data() } as StaticPage;
                    setPage(pageData);
                }
            } catch (error) {
                console.error("Error fetching static page:", error);
                setNotFound(true);
            } finally {
                setIsLoading(false);
            }
        };

        fetchPage();
    }, [slug]);

    if (isLoading) {
        return (
            <div className="flex flex-col min-h-screen items-center p-8 bg-muted">
                <Skeleton className="h-16 w-full max-w-4xl" />
                <Skeleton className="h-[60vh] w-full max-w-4xl mt-8" />
            </div>
        );
    }
    
    if (notFound) {
         return (
            <div className="flex flex-col min-h-screen items-center justify-center text-center p-8 bg-muted">
                <Card className="max-w-md">
                    <CardHeader>
                        <CardTitle className="text-4xl font-bold">404 - Page Not Found</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <p className="text-muted-foreground">The page you're looking for doesn't exist or has been moved.</p>
                    </CardContent>
                    <CardFooter>
                         <Link href="/" passHref>
                            <Button className="w-full">
                                <ArrowLeft className="mr-2 h-4 w-4" /> Return to Home
                            </Button>
                        </Link>
                    </CardFooter>
                </Card>
            </div>
        );
    }
    
    if (!page) return null;

    return (
        <div className="flex flex-col min-h-screen bg-muted/40">
             <header className="sticky top-0 z-30 flex h-16 items-center gap-4 border-b bg-background/80 px-4 backdrop-blur-sm md:px-6">
                <Link href="/" passHref>
                    <Button variant="outline">
                        <ArrowLeft className="mr-2 h-4 w-4" />
                        Return to Home
                    </Button>
                </Link>
            </header>
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                <div className="max-w-4xl mx-auto">
                    <Card>
                        <CardHeader>
                            <CardTitle className="text-4xl font-headline text-center">{page.title}</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="prose dark:prose-invert max-w-none" dangerouslySetInnerHTML={{ __html: sanitizeHtml(page.content) }} />
                        </CardContent>
                        {page.showPrintButton && (
                            <CardFooter className="justify-center">
                                <Button onClick={() => window.print()}>
                                    <Printer className="mr-2 h-4 w-4" />
                                    Print Page
                                </Button>
                            </CardFooter>
                        )}
                    </Card>
                </div>
            </main>
        </div>
    );
}
