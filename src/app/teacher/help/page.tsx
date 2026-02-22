
'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { db } from '@/lib/firebase';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { ArrowLeft, LifeBuoy, Loader2, MessageSquare } from "lucide-react";
import type { HelpArticle } from '@/components/admin/help-article-editor';
import { sanitizeHtml } from '@/lib/sanitize';

export default function TeacherHelpPage() {
    const router = useRouter();
    const [articles, setArticles] = useState<HelpArticle[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const q = query(collection(db, 'content', 'help', 'articles'), where('audience', '==', 'teacher'));
        const unsubscribeArticles = onSnapshot(q, (snapshot) => {
            const articlesData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as HelpArticle))
                .sort((a, b) => a.order - b.order);
            setArticles(articlesData);
            setIsLoading(false);
        });

        return () => {
            unsubscribeArticles();
        };
    }, [router]);
    
    const getYouTubeEmbedUrl = (url: string) => {
        if (!url) return '';
        const videoIdMatch = url.match(/(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:[^\/\n\s]+\/\S+\/|(?:v|e(?:mbed)?)\/|\S*?[?&]v=)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
        return videoIdMatch ? `https://www.youtube.com/embed/${videoIdMatch[1]}` : '';
    };

    return (
        <div className="flex flex-col min-h-screen bg-muted/40">
            <header className="sticky top-0 z-30 flex h-16 items-center gap-4 border-b bg-background/80 px-4 backdrop-blur-sm md:px-6">
                <Link href="/teacher/dashboard" passHref>
                    <Button variant="outline">
                        <ArrowLeft className="mr-2 h-4 w-4" />
                        Return to Podium
                    </Button>
                </Link>
            </header>
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                <div className="max-w-3xl mx-auto space-y-8">
                    <Card>
                        <CardHeader className="text-center">
                            <LifeBuoy className="h-16 w-16 mx-auto text-primary mb-4" />
                            <CardTitle className="text-4xl font-bold">The Grandmaster's Guide</CardTitle>
                            <CardDescription className="text-lg">
                                A complete guide to managing your guild and leading your students to victory.
                            </CardDescription>
                        </CardHeader>
                    </Card>
                    
                    <Card>
                        <CardHeader>
                            <CardTitle>The Grand Forum</CardTitle>
                            <CardDescription>A place for Guild Leaders to collaborate, ask questions, and share ideas.</CardDescription>
                        </CardHeader>
                        <CardContent>
                             <Link href="/teacher/grand-forum" passHref>
                                <Button className="w-full">
                                    <MessageSquare className="mr-2 h-5 w-5"/>
                                    Enter The Grand Forum
                                </Button>
                            </Link>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle>Frequently Asked Questions</CardTitle>
                        </CardHeader>
                        <CardContent>
                           {isLoading ? (
                              <Loader2 className="h-8 w-8 mx-auto animate-spin" />
                          ) : (
                            <Accordion type="single" collapsible className="w-full">
                              {articles.map(article => (
                                <AccordionItem value={article.id} key={article.id}>
                                  <AccordionTrigger className="text-lg">{article.title}</AccordionTrigger>
                                  <AccordionContent className="prose dark:prose-invert max-w-none">
                                    <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(article.content) }} />
                                    {article.videoUrl && (
                                      <div className="aspect-video mt-4">
                                        <iframe 
                                            className="w-full h-full rounded-lg"
                                            src={getYouTubeEmbedUrl(article.videoUrl)} 
                                            title={article.title}
                                            frameBorder="0" 
                                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" 
                                            allowFullScreen>
                                        </iframe>
                                      </div>
                                    )}
                                  </AccordionContent>
                                </AccordionItem>
                              ))}
                            </Accordion>
                          )}
                        </CardContent>
                    </Card>
                     <div className="text-center">
                         <Link href="/teacher/dashboard" passHref>
                            <Button size="lg" variant="default">
                                Return to Podium
                            </Button>
                        </Link>
                    </div>
                </div>
            </main>
        </div>
    );
}
