
'use client';

import { useRef, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { LogIn, UserPlus } from 'lucide-react';
import Link from 'next/link';
import Image from 'next/image';

export default function SplashPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const loopCount = useRef(0);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleVideoEnd = () => {
      loopCount.current += 1;
      if (loopCount.current < 5) {
        video.play();
      } else {
        // After 5 loops, it will stop on the last frame automatically
        // because the 'loop' attribute is removed.
      }
    };

    video.addEventListener('ended', handleVideoEnd);

    // Cleanup the event listener when the component unmounts
    return () => {
      video.removeEventListener('ended', handleVideoEnd);
    };
  }, []);
  
  const getYouTubeEmbedUrl = (url: string) => {
    if (!url) return '';
    let videoId = '';
    if (url.includes('youtu.be/')) {
        videoId = url.split('youtu.be/')[1];
    } else if (url.includes('watch?v=')) {
        videoId = url.split('watch?v=')[1];
    }
    const ampersandPosition = videoId.indexOf('&');
    if (ampersandPosition !== -1) {
        videoId = videoId.substring(0, ampersandPosition);
    }
    return `https://www.youtube.com/embed/${videoId}`;
  };

  return (
    <div className="relative min-h-screen w-full flex flex-col p-4 text-center text-white">
      {/* Background Video */}
      <video
        ref={videoRef}
        autoPlay
        muted
        className="absolute top-0 left-0 w-full h-full object-cover -z-10"
      >
        <source 
            src="https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Web%20Backgrounds%2Fenvato_video_gen_Aug_16_2025_17_50_14.mp4?alt=media&token=d32b0924-e480-4138-a031-a15d18096a12" 
            type="video/mp4" 
        />
        Your browser does not support the video tag.
      </video>
      
      {/* Overlay */}
      <div className="absolute inset-0 bg-black/60 -z-10" />

      {/* Content */}
      <main className="z-10 flex-grow flex flex-col items-center justify-between animate-in fade-in-50 duration-1000">
        
        {/* Top Banner Container */}
        <div className="w-full max-w-4xl px-4 pt-8">
            <div className="relative w-full rounded-lg overflow-hidden" style={{ paddingBottom: '25%' /* 4:1 Aspect Ratio */ }}>
                <Image
                    src="https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Web%20Backgrounds%2FChatGPT%20Image%20Aug%2016%2C%202025%2C%2011_00_06%20AM.png?alt=media&token=aacf3b7b-649a-4c93-82ac-c736cc4b91eb"
                    alt="Academy of Heroes Banner"
                    fill
                    className="object-fill"
                    data-ai-hint="fantasy banner"
                    priority
                />
            </div>
        </div>

        {/* Centered Content Container */}
        <div className="flex flex-col items-center justify-center space-y-6">
            <header className="space-y-4">
              <h1 className="text-5xl md:text-7xl font-bold font-headline text-shadow-lg">
                Turn Any Lesson Into an Epic Quest.
              </h1>
              <p className="text-lg md:text-xl max-w-3xl mx-auto text-white/90 text-shadow-lg">
                Capture student imagination by transforming your curriculum into a thrilling fantasy adventure. Boost engagement, reward progress, and make learning unforgettable with the power of swords, sorcery, and storytelling.
              </p>
            </header>

            <div className="my-8">
                <h2 className="text-3xl font-headline mb-4">See it in Action!</h2>
                 <div className="w-full max-w-2xl mx-auto aspect-video rounded-xl overflow-hidden shadow-2xl border-4 border-primary/50">
                    <iframe
                        className="w-full h-full"
                        src={getYouTubeEmbedUrl("https://www.youtube.com/watch?v=7-pLyi3D9Bg")}
                        title="YouTube video player"
                        frameBorder="0"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                    ></iframe>
                </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-4">
              <Link href="/login" passHref>
                <Button size="lg" className="w-full sm:w-auto text-lg py-7 px-8">
                  <LogIn className="mr-2" />
                  Student & Teacher Login
                </Button>
              </Link>
               <Link href="/about" passHref>
                <Button size="lg" variant="secondary" className="w-full sm:w-auto text-lg py-7 px-8">
                  About the Academy
                </Button>
              </Link>
            </div>
        </div>

        {/* Footer placeholder to balance the layout */}
        <div className="w-full max-w-5xl py-4 invisible">
            <div className="container mx-auto flex flex-col sm:flex-row justify-between items-center text-sm">
                <p>&copy; {new Date().getFullYear()} Academy of Heroes. All rights reserved.</p>
                <div className="flex gap-4 mt-2 sm:mt-0">
                    <Link href="/support" className="hover:text-white transition-colors">Support</Link>
                    <Link href="/privacy-policy" className="hover:text-white transition-colors">Privacy Policy</Link>
                    <Link href="/terms-of-service" className="hover:text-white transition-colors">Terms of Service</Link>
                </div>
            </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="z-10 w-full max-w-5xl py-4 text-white/70 mx-auto">
          <div className="container mx-auto flex flex-col sm:flex-row justify-between items-center text-sm">
            <p>&copy; {new Date().getFullYear()} Academy of Heroes. All rights reserved.</p>
            <div className="flex items-center gap-4 mt-4 sm:mt-0">
                <Link href="https://www.facebook.com/profile.php?id=61579600810397" target="_blank" rel="noopener noreferrer" className="hover:opacity-80 transition-opacity">
                    <Image src="https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/social%20icons%2F5841491.png?alt=media&token=f429cb50-dc5a-4e9a-bfeb-55dcc10a8a0f" alt="Facebook" width={24} height={24} />
                </Link>
                <Link href="https://www.youtube.com/@AcademyofHeroes-t1r" target="_blank" rel="noopener noreferrer" className="hover:opacity-80 transition-opacity">
                    <Image src="https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/social%20icons%2F5771788.png?alt=media&token=4c41c6e3-2008-4ee0-8f0f-2781674037d2" alt="YouTube" width={24} height={24} />
                </Link>
                <Link href="https://www.instagram.com" target="_blank" rel="noopener noreferrer" className="hover:opacity-80 transition-opacity">
                    <Image src="https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/social%20icons%2F5772032.png?alt=media&token=30c2c0fb-2ac2-4aeb-ba5d-1f0b3f7473af" alt="Instagram" width={24} height={24} />
                </Link>
                 <Link href="https://www.tiktok.com/@academyheroes?_t=ZP-8zjqRfHMWRK&_r=1" target="_blank" rel="noopener noreferrer" className="hover:opacity-80 transition-opacity">
                    <Image src="https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/social%20icons%2F3046121.png?alt=media&token=5e878042-9fa1-4703-9539-f75a31e3f9be" alt="TikTok" width={24} height={24} />
                </Link>
            </div>
            <div className="flex gap-4 mt-4 sm:mt-0">
                <Link href="/support" className="hover:text-white transition-colors">Support</Link>
                <Link href="/privacy-policy" className="hover:text-white transition-colors">Privacy Policy</Link>
                <Link href="/terms-of-service" className="hover:text-white transition-colors">Terms of Service</Link>
            </div>
          </div>
      </footer>
    </div>
  );
}
