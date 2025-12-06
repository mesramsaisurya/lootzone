
import React, { useState, useEffect, useCallback } from 'react';
import { 
  Trophy, Users, Wallet, Plus, Swords, ShieldAlert, LogOut, 
  Menu, Bell, ChevronRight, User as UserIcon, Camera, 
  Zap, DollarSign, RefreshCw, History, Ghost, Chrome, Flame, X, Phone, Smartphone, Mail
} from 'lucide-react';
import { 
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, 
  CartesianGrid 
} from 'recharts';
import { Button, Card, Input, Badge, StatCard } from './components/Shared';
import { 
  User, ViewState, Rank, Tournament, ServerTier, SERVER_PRICING, 
  MatchResult, Transaction 
} from './types';
import { generateTournamentHype, analyzeDispute } from './services/geminiService';
import { supabase } from './lib/supabaseClient';
import { Session } from '@supabase/supabase-js';

// --- Main App Component ---

const App: React.FC = () => {
  const [view, setView] = useState<ViewState>('splash');
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [activeTournament, setActiveTournament] = useState<Tournament | null>(null);
  const [notifications, setNotifications] = useState<string[]>([]);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [loading, setLoading] = useState(false);

  // Initialize Data & Auth
  useEffect(() => {
    // Check for existing session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session) {
        fetchProfile(session.user.id);
      } else {
        setTimeout(() => setView('auth'), 2000); // Delay for splash
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session) {
        fetchProfile(session.user.id);
      } else {
        // Only redirect to auth if we are not in guest mode (user exists but is null)
        // If we manually logged out, user is null.
        if (!user || !user.id.startsWith('guest-')) {
          setUser(null);
          setView('auth');
        }
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // Real-time Tournament Updates
  useEffect(() => {
    if (view === 'home' || view === 'tournament-detail') {
      fetchTournaments();

      const subscription = supabase
        .channel('public:tournaments')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'tournaments' }, (payload) => {
          if (payload.eventType === 'INSERT') {
             setTournaments(prev => [mapTournament(payload.new), ...prev]);
          } else if (payload.eventType === 'UPDATE') {
             const updated = mapTournament(payload.new);
             setTournaments(prev => prev.map(t => t.id === updated.id ? updated : t));
             if (activeTournament && activeTournament.id === updated.id) {
               setActiveTournament(updated);
             }
          }
        })
        .subscribe();

      return () => {
        supabase.removeChannel(subscription);
      };
    }
  }, [view, activeTournament?.id]);

  const mapTournament = (data: any): Tournament => ({
    ...data,
    players: Array.isArray(data.players) ? data.players : []
  });

  const fetchProfile = async (userId: string) => {
    setLoading(true);
    try {
      // Retry logic in case trigger hasn't finished creating the profile yet
      let retries = 3;
      let data = null;
      
      while (retries > 0 && !data) {
        const { data: profile, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .single();
        
        if (profile) {
          data = profile;
        } else {
          await new Promise(r => setTimeout(r, 1000)); // Wait 1s
          retries--;
        }
      }

      if (!data) {
        // Fallback: Manually create if trigger failed completely
        console.warn("Profile not found after retries, creating manually...");
        const newProfile = {
          id: userId,
          email: session?.user.email,
          name: session?.user.email?.split('@')[0] || 'Player',
          wallet_balance: 0,
          verified_rank: null,
          avatar_url: `https://picsum.photos/seed/${userId}/100`
        };
        const { data: created, error } = await supabase.from('profiles').insert(newProfile).select().single();
        if (error) throw error;
        data = created;
      }

      const mappedUser: User = {
        id: data.id,
        name: data.name,
        email: data.email,
        phone: data.phone,
        gpay_number: data.gpay_number,
        verified_rank: data.verified_rank,
        wallet_balance: data.wallet_balance,
        kyc_status: data.kyc_status,
        banned: data.banned,
        isAdmin: data.is_admin,
        avatarUrl: data.avatar_url
      };
      
      setUser(mappedUser);

      // Routing Logic
      if (!mappedUser.phone || !mappedUser.gpay_number) {
        setView('complete-profile');
      } else if (mappedUser.verified_rank) {
        setView(prev => prev === 'auth' || prev === 'splash' || prev === 'complete-profile' ? 'home' : prev);
      } else {
        setView('verification');
      }
    } catch (error) {
      console.error('Error fetching profile:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchTournaments = async () => {
    const { data, error } = await supabase
      .from('tournaments')
      .select('*')
      .order('created_at', { ascending: false });
    
    if (data) {
      setTournaments(data.map(mapTournament));
    } else if (error) {
      console.error('Error fetching tournaments:', error);
    }
  };

  const handleRankImport = async () => {
    if (!user) return;
    setLoading(true);
    // Simulate rank verification API call
    setTimeout(async () => {
      try {
        // If guest, just update local state
        if (user.id.startsWith('guest-')) {
          setUser({ ...user, verified_rank: Rank.DIAMOND });
          setView('home');
          setLoading(false);
          return;
        }

        const { error } = await supabase
          .from('profiles')
          .update({ verified_rank: Rank.DIAMOND })
          .eq('id', user.id);
        
        if (error) throw error;
        
        setUser({ ...user, verified_rank: Rank.DIAMOND });
        setView('home');
      } catch (err) {
        console.error('Verification failed', err);
        alert('Verification failed. Please try again.');
      } finally {
        setLoading(false);
      }
    }, 1500);
  };

  const handleCreateTournament = async (newTournament: Tournament) => {
    setLoading(true);
    try {
      if (user?.id.startsWith('guest-')) {
        alert("Guest accounts cannot create live tournaments. Sign up to host!");
        return;
      }

      if (user?.wallet_balance && user.wallet_balance < 100) {
        alert("Insufficient Flame Coins to create tournament deposit.");
        return;
      }

      const hype = await generateTournamentHype(newTournament);
      
      const tournamentData = {
        name: newTournament.name,
        host_id: user?.id,
        mode: newTournament.mode,
        entry_fee: newTournament.entry_fee,
        server_tier: newTournament.server_tier,
        max_players: newTournament.max_players,
        status: 'open',
        scheduled_at: newTournament.scheduled_at,
        hype_message: hype,
        players: [user?.id], // Initialize with host
        net_profit_projection: newTournament.net_profit_projection,
        winner_payout_projection: newTournament.winner_payout_projection
      };

      const { error } = await supabase
        .from('tournaments')
        .insert(tournamentData);

      if (error) throw error;

      setView('home');
      setNotifications(prev => [`Created "${newTournament.name}"`, ...prev]);
    } catch (error) {
      console.error('Error creating tournament:', error);
      alert('Failed to create tournament.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    if (user?.id.startsWith('guest-')) {
      setUser(null);
      setView('auth');
    } else {
      await supabase.auth.signOut();
      setUser(null);
      setView('auth');
    }
    setShowMobileMenu(false);
  };

  const handleGuestLogin = () => {
    const guestUser: User = {
      id: `guest-${Math.random().toString(36).substr(2, 9)}`,
      name: 'Drifter_Guest',
      email: 'guest@lootzone.gg',
      phone: '0000000000',
      gpay_number: '0000000000',
      verified_rank: null,
      wallet_balance: 100,
      kyc_status: 'none',
      banned: false,
      isAdmin: false,
      avatarUrl: `https://picsum.photos/seed/${Date.now()}/100`
    };
    setUser(guestUser);
    setView('home'); // Guests skip verification for better UX, or go to verification if you want strict flow
  };

  // --- Views ---

  const SplashView = () => (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute inset-0 bg-[url('https://picsum.photos/1920/1080?blur=10')] opacity-20 bg-cover bg-center"></div>
      <div className="z-10 text-center">
        <div className="w-32 h-32 bg-neonPink rounded-full blur-[50px] absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 opacity-50 animate-pulse"></div>
        <img 
          src="https://picsum.photos/200/200" 
          alt="LootZone Mascot" 
          className="w-32 h-32 rounded-full border-4 border-neonCyan mb-6 mx-auto shadow-[0_0_30px_#00e5ff] animate-bounce relative z-20"
        />
        <h1 className="text-6xl font-display font-black text-transparent bg-clip-text bg-gradient-to-r from-neonPink to-neonCyan animate-glitch mb-2">
          LOOTZONE
        </h1>
        <p className="text-xl text-slate-300 tracking-widest uppercase font-mono">Drop. Loot. Win.</p>
      </div>
    </div>
  );

  const AuthView = () => {
    const [isSignUp, setIsSignUp] = useState(false);
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [authLoading, setAuthLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');
    const [showResend, setShowResend] = useState(false);

    const handleAuth = async (e: React.FormEvent) => {
      e.preventDefault();
      setAuthLoading(true);
      setErrorMsg('');
      setShowResend(false);
      
      try {
        if (isSignUp) {
          const { error } = await supabase.auth.signUp({
            email,
            password,
          });
          if (error) throw error;
          alert('Confirmation link sent! Please check your email to verify your account.');
          setIsSignUp(false);
        } else {
          const { error } = await supabase.auth.signInWithPassword({
            email,
            password,
          });
          if (error) throw error;
        }
      } catch (err: any) {
        console.error("Auth Error", err);
        const msg = err.message || JSON.stringify(err);
        if (msg === 'Invalid login credentials') {
          setErrorMsg('Invalid credentials. If you signed up, please verify your email.');
        } else if (msg.includes('Email not confirmed')) {
          setErrorMsg('Account inactive. Email verification required.');
          setShowResend(true);
        } else {
          setErrorMsg(msg);
        }
      } finally {
        setAuthLoading(false);
      }
    };

    const handleResendEmail = async () => {
      setAuthLoading(true);
      try {
        const { error } = await supabase.auth.resend({
          type: 'signup',
          email: email
        });
        if (error) throw error;
        alert("Verification email resent! Check your spam folder.");
        setShowResend(false);
      } catch (err: any) {
        setErrorMsg(err.message || "Failed to resend email");
      } finally {
        setAuthLoading(false);
      }
    };

    const handleGoogleLogin = async () => {
      setAuthLoading(true);
      setErrorMsg('');
      try {
        const { error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo: window.location.origin
          }
        });
        if (error) throw error;
      } catch (err: any) {
        setErrorMsg(err.message || "Google Sign-In Failed");
        setAuthLoading(false);
      }
    };

    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6 relative overflow-hidden">
        {/* Dynamic Background Elements */}
        <div className="absolute top-0 left-0 w-full h-full overflow-hidden z-0 pointer-events-none">
          <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-neonPink/20 blur-[100px] rounded-full"></div>
          <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-neonCyan/20 blur-[100px] rounded-full"></div>
        </div>

        <div className="w-full max-w-md z-10 relative">
          <div className="text-center mb-10">
            <h2 className="text-4xl font-display font-bold text-white mb-2 tracking-wide drop-shadow-md">{isSignUp ? 'Initialize' : 'Jack In'}</h2>
            <p className="text-slate-400">{isSignUp ? 'Create your legacy.' : 'Access the underground network.'}</p>
          </div>
          <form onSubmit={handleAuth} className="space-y-5 bg-surface/50 backdrop-blur-xl p-8 rounded-2xl border border-white/10 shadow-2xl">
            <Input 
              type="email" 
              placeholder="EMAIL ADDRESS" 
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required 
              className="bg-black/40 border-slate-700 focus:border-neonPink transition-all"
            />
            <Input 
              type="password" 
              placeholder="PASSWORD" 
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required 
              className="bg-black/40 border-slate-700 focus:border-neonPink transition-all"
            />
            
            {errorMsg && (
              <div className="bg-red-500/10 border border-red-500/50 text-red-400 p-3 rounded text-sm text-center animate-pulse">
                <p className="font-bold mb-1">ACCESS DENIED</p>
                <p>{errorMsg}</p>
                {showResend && (
                  <button 
                    type="button" 
                    onClick={handleResendEmail}
                    className="mt-2 text-white underline text-xs hover:text-neonCyan"
                  >
                    Resend Confirmation Link
                  </button>
                )}
                <div className="mt-2 text-[10px] text-slate-400">
                  Can't verify? Try "Browse as Guest" below.
                </div>
              </div>
            )}
            
            <Button fullWidth type="submit" icon={Zap} isLoading={authLoading} className="shadow-lg shadow-neonPink/20">
              {isSignUp ? 'Register' : 'Sign In'}
            </Button>
            
            <div className="relative border-t border-white/10 my-6">
               <span className="absolute left-1/2 -top-3 -translate-x-1/2 bg-surface px-2 text-xs text-slate-500 uppercase tracking-widest">Or connect with</span>
            </div>

            <div className="space-y-3">
              <Button 
                type="button" 
                className="bg-white text-slate-900 hover:bg-slate-200 border-none shadow-lg" 
                fullWidth 
                icon={Chrome} 
                onClick={handleGoogleLogin} 
                disabled={authLoading}
              >
                Sign in with Google
              </Button>

              <Button type="button" variant="secondary" fullWidth icon={Ghost} onClick={handleGuestLogin} disabled={authLoading}>
                Browse as Guest
              </Button>
            </div>

            <div className="text-center pt-2">
              <button 
                type="button" 
                onClick={() => { setIsSignUp(!isSignUp); setErrorMsg(''); setShowResend(false); }}
                className="text-sm text-neonCyan hover:text-white transition-colors"
              >
                {isSignUp ? 'Already have an account? Sign In' : 'Need an account? Sign Up'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  };

  const CompleteProfileView = () => {
    const [formData, setFormData] = useState({
      name: user?.name || '',
      phone: '',
      gpay_number: ''
    });
    const [saveLoading, setSaveLoading] = useState(false);

    const handleSave = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!user) return;
      setSaveLoading(true);

      try {
        const { error } = await supabase
          .from('profiles')
          .update({
            name: formData.name,
            phone: formData.phone,
            gpay_number: formData.gpay_number
          })
          .eq('id', user.id);

        if (error) throw error;

        // Update local state and proceed
        const updatedUser = { ...user, ...formData };
        setUser(updatedUser);
        
        if (updatedUser.verified_rank) {
          setView('home');
        } else {
          setView('verification');
        }

      } catch (err: any) {
        console.error("Profile update failed", err);
        // Check for specific Postgres error code '42703' (undefined_column) or text match
        if (err.code === '42703' || (err.message && err.message.includes('column'))) {
            alert("Database Schema Error: Your database is missing the 'phone' or 'gpay_number' columns.\n\nI will proceed in LOCAL MODE so you can use the app.\n\nTo fix permanently, run the SQL command provided in the chat.");
            
            // FALLBACK: Proceed locally so the user isn't stuck
            const updatedUser = { ...user, ...formData };
            setUser(updatedUser);
            if (updatedUser.verified_rank) {
                setView('home');
            } else {
                setView('verification');
            }
        } else {
            alert(`Failed to save profile: ${err.message || 'Unknown error'}`);
        }
      } finally {
        setSaveLoading(false);
      }
    };

    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <Card className="w-full max-w-md" title="Complete Setup">
          <p className="text-slate-400 mb-6 text-sm">
            We need a few details to process your tournament winnings and verify your identity.
          </p>
          <form onSubmit={handleSave} className="space-y-4">
             <Input 
                label="Display Name"
                value={formData.name}
                onChange={e => setFormData({...formData, name: e.target.value})}
                required
             />
             <Input 
                label="Phone Number"
                type="tel"
                placeholder="10-digit Mobile Number"
                value={formData.phone}
                onChange={e => setFormData({...formData, phone: e.target.value})}
                required
                minLength={10}
             />
             <Input 
                label="GPay / UPI Number"
                type="tel"
                placeholder="For Payouts"
                value={formData.gpay_number}
                onChange={e => setFormData({...formData, gpay_number: e.target.value})}
                required
                minLength={10}
             />
             <div className="text-xs text-slate-500 bg-slate-800 p-2 rounded flex gap-2">
                <ShieldAlert size={16} />
                Used securely for payouts and verification only.
             </div>
             
             <Button fullWidth type="submit" isLoading={saveLoading}>Save & Continue</Button>
          </form>
        </Card>
      </div>
    );
  };

  const VerificationView = () => (
    <div className="min-h-screen bg-background p-6 flex flex-col items-center justify-center">
      <Card className="max-w-md w-full" title="Identity Check">
        <p className="text-slate-300 mb-6">
          LootZone is exclusively for the elite. 
          <span className="text-neonPink font-bold"> Diamond+ Rank Required.</span>
        </p>
        
        <div className="space-y-4">
          <Button fullWidth onClick={handleRankImport} icon={RefreshCw} isLoading={loading}>
            Import from Game Profile
          </Button>
          
          <div className="relative border-t border-slate-700 my-4">
            <span className="absolute left-1/2 -top-3 -translate-x-1/2 bg-surface px-2 text-xs text-slate-500">OR</span>
          </div>

          <div className="border-2 border-dashed border-slate-700 rounded-lg p-8 text-center hover:border-neonCyan transition-colors cursor-pointer">
            <Camera className="mx-auto text-slate-500 mb-2" />
            <span className="text-sm text-slate-400">Upload Rank Screenshot</span>
            <input type="file" className="hidden" accept="image/*" />
          </div>
          
          <div className="text-center mt-4">
            <button onClick={handleLogout} className="text-xs text-red-400 hover:text-red-300">Logout</button>
          </div>
        </div>
      </Card>
    </div>
  );

  const HomeView = () => (
    <div className="space-y-6 pb-20">
      {/* Live Ticker */}
      <div className="bg-neonPink/10 border-y border-neonPink/20 py-2 overflow-hidden whitespace-nowrap">
        <div className="inline-block animate-marquee px-4 text-neonPink text-sm font-mono">
          LIVE: USER_99 JUST WON 4,500 COINS • TOURNAMENT #T45 STARTING IN 5 MIN • JACKPOT POOL 50,000 FLAME COINS •
        </div>
      </div>

      <div className="px-4">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-2xl font-display text-white">Active Riots</h2>
          <Button variant="secondary" onClick={() => setView('create-tournament')} icon={Plus}>Create</Button>
        </div>

        {/* Tournament Carousel */}
        {tournaments.length === 0 ? (
          <div className="text-center text-slate-500 py-10 border border-dashed border-slate-800 rounded">
            No active tournaments found.<br/> 
            {user?.id.startsWith('guest-') ? 'Sign up to create one!' : 'Be the first to create one!'}
          </div>
        ) : (
          <div className="flex gap-4 overflow-x-auto pb-4 snap-x">
            {tournaments.map(t => (
              <div key={t.id} className="min-w-[85vw] sm:min-w-[350px] snap-center">
                <Card className="h-full border-l-4 border-l-neonCyan hover:bg-slate-800 transition-colors cursor-pointer group">
                  <div onClick={() => { setActiveTournament(t); setView('tournament-detail'); }}>
                    <div className="flex justify-between items-start mb-2">
                      <Badge type={t.status === 'active' ? 'success' : 'info'}>{t.status}</Badge>
                      <div className="flex items-center gap-1 text-neonCyan font-bold">
                        <Flame size={14} className="fill-neonCyan" />
                        <span>{t.entry_fee} Entry</span>
                      </div>
                    </div>
                    <h3 className="text-xl font-bold text-white mb-1 group-hover:text-neonCyan transition-colors">{t.name}</h3>
                    <div className="text-xs text-slate-400 mb-3 flex gap-3">
                      <span className="flex items-center gap-1"><Users size={12}/> {t.players?.length || 0}/{t.max_players}</span>
                      <span className="flex items-center gap-1"><Swords size={12}/> {t.mode}</span>
                    </div>
                    {t.hype_message && (
                      <div className="bg-black/30 p-2 rounded text-xs text-slate-300 italic border-l-2 border-neonPink">
                        "{t.hype_message}"
                      </div>
                    )}
                  </div>
                </Card>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="px-4">
        <h3 className="text-lg font-display text-white mb-4">Quick Actions</h3>
        <div className="grid grid-cols-2 gap-4">
          <div 
            onClick={() => setView('wallet')}
            className="bg-slate-800 p-4 rounded border border-slate-700 flex flex-col items-center justify-center gap-2 hover:bg-slate-700 cursor-pointer"
          >
            <Wallet className="text-neonPink" />
            <span className="font-bold">Vault</span>
          </div>
           <div 
            className="bg-slate-800 p-4 rounded border border-slate-700 flex flex-col items-center justify-center gap-2 hover:bg-slate-700 cursor-pointer"
          >
            <Trophy className="text-yellow-500" />
            <span className="font-bold">My Matches</span>
          </div>
        </div>
      </div>
    </div>
  );

  const CreateTournamentView = () => {
    const [form, setForm] = useState({
      name: '',
      mode: 'Solo' as 'Solo' | 'Squad',
      entry: 50,
      players: 48,
      server: ServerTier.SERVER1
    });

    const serverCost = SERVER_PRICING[form.server];
    const grossPot = form.entry * form.players;
    const netProfit = grossPot - serverCost; 
    const winnerShare = Math.floor(netProfit * 0.9);
    const platformShare = Math.floor(netProfit * 0.1);

    const handleSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      const newTournament: Tournament = {
        id: '', // Generated by DB
        name: form.name,
        host_id: user?.id || 'unknown',
        mode: form.mode,
        entry_fee: form.entry,
        max_players: form.players,
        server_tier: form.server,
        players: [],
        status: 'open',
        scheduled_at: new Date(Date.now() + 3600000).toISOString(), // +1 hour default
        net_profit_projection: netProfit,
        winner_payout_projection: winnerShare
      };
      handleCreateTournament(newTournament);
    };

    return (
      <div className="p-4 pb-20 max-w-2xl mx-auto">
        <div className="flex items-center gap-4 mb-6">
           <Button variant="ghost" onClick={() => setView('home')} className="p-0">←</Button>
           <h2 className="text-2xl font-display text-white">Create Riot</h2>
        </div>
        <form onSubmit={handleSubmit}>
          <Card className="space-y-4">
            <Input 
              label="Tournament Name" 
              placeholder="e.g. Midnight Madness" 
              value={form.name}
              onChange={e => setForm({...form, name: e.target.value})}
              required
            />
            
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-slate-400 text-sm mb-1 font-mono uppercase">Mode</label>
                <select 
                  className="w-full bg-background border border-slate-600 text-white px-4 py-3 rounded-sm outline-none"
                  value={form.mode}
                  onChange={e => setForm({...form, mode: e.target.value as any})}
                >
                  <option value="Solo">Solo</option>
                  <option value="Squad">Squad</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 text-sm mb-1 font-mono uppercase">Max Players</label>
                <input 
                  type="number" 
                  className="w-full bg-background border border-slate-600 text-white px-4 py-3 rounded-sm outline-none"
                  value={form.players}
                  onChange={e => setForm({...form, players: Number(e.target.value)})}
                />
              </div>
            </div>

            <Input 
              label="Entry Fee (Flame Coins)" 
              type="number"
              value={form.entry}
              onChange={e => setForm({...form, entry: Number(e.target.value)})}
            />

            <div>
              <label className="block text-slate-400 text-sm mb-1 font-mono uppercase">Server Tier</label>
              <div className="grid grid-cols-2 gap-2 mt-2">
                {Object.entries(SERVER_PRICING).map(([tier, cost]) => (
                  <div 
                    key={tier}
                    onClick={() => setForm({...form, server: tier as ServerTier})}
                    className={`p-3 border rounded cursor-pointer text-center ${form.server === tier ? 'border-neonPink bg-neonPink/10 text-white' : 'border-slate-700 text-slate-500'}`}
                  >
                    <div className="font-bold uppercase">{tier}</div>
                    <div className="text-xs">Cost: 🔥 {cost}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Live Pricing Preview */}
            <div className="bg-slate-900 p-4 rounded border border-slate-700 mt-6">
              <h4 className="text-neonCyan font-mono text-sm mb-3 border-b border-slate-700 pb-2">POT ESTIMATION</h4>
              <div className="flex justify-between text-sm text-slate-400 mb-1">
                <span>Total Pool</span>
                <span>🔥 {grossPot}</span>
              </div>
              <div className="flex justify-between text-sm text-slate-400 mb-1">
                <span>Server Fee</span>
                <span className="text-red-400">- 🔥 {serverCost}</span>
              </div>
              <div className="flex justify-between text-lg font-bold text-white mt-2 pt-2 border-t border-slate-700">
                <span>WINNER TAKES (90%)</span>
                <span className="text-neonPink">🔥 {winnerShare > 0 ? winnerShare : 0}</span>
              </div>
              <div className="text-xs text-center text-slate-500 mt-2">Platform Fee (10%): 🔥 {platformShare}</div>
            </div>

            <Button type="submit" fullWidth icon={Swords} isLoading={loading}>Launch Tournament</Button>
          </Card>
        </form>
      </div>
    );
  };

  const TournamentDetailView = () => {
    if (!activeTournament) return null;
    const isJoined = activeTournament.players.includes(user?.id || '');

    const handleJoin = async () => {
      if(!user) return;
      setLoading(true);
      try {
        if (user.id.startsWith('guest-')) {
          // Guest join simulation
          const newPlayers = [...activeTournament.players, user.id];
          // Guest cannot write to DB, so we simulate strictly local if we want, but logic fails for real lobby sync.
          // For guests, we will just alert.
          alert("Guests cannot join ranked tournaments. Please sign in.");
          return;
        }

        const newPlayers = [...activeTournament.players, user.id];
        const { error } = await supabase
          .from('tournaments')
          .update({ players: newPlayers })
          .eq('id', activeTournament.id);

        if(error) throw error;
        
        // No manual state update needed, subscription handles it
      } catch (err) {
        console.error("Failed to join", err);
        alert("Failed to join tournament");
      } finally {
        setLoading(false);
      }
    };

    return (
      <div className="p-4 pb-20 max-w-3xl mx-auto space-y-6">
        <Button variant="ghost" onClick={() => setView('home')} className="pl-0">← Back to Lobby</Button>
        
        <div className="relative overflow-hidden rounded-lg p-6 border border-neonCyan/30 bg-gradient-to-br from-surface to-background">
          <div className="absolute top-0 right-0 p-4 opacity-10">
            <Swords size={120} />
          </div>
          <Badge type="success">{activeTournament.status}</Badge>
          <h1 className="text-3xl font-display font-bold text-white mt-2 mb-1">{activeTournament.name}</h1>
          <p className="text-neonCyan font-mono flex items-center gap-2">
            Prize Pool: <Flame size={16} /> {activeTournament.winner_payout_projection}
          </p>
          
          <div className="grid grid-cols-2 gap-4 mt-6">
             <div className="bg-black/40 p-3 rounded">
                <div className="text-slate-400 text-xs uppercase">Mode</div>
                <div className="text-white font-bold">{activeTournament.mode}</div>
             </div>
             <div className="bg-black/40 p-3 rounded">
                <div className="text-slate-400 text-xs uppercase">Entry</div>
                <div className="text-white font-bold flex items-center gap-1">
                  <Flame size={14} /> {activeTournament.entry_fee}
                </div>
             </div>
          </div>
        </div>

        {activeTournament.hype_message && (
          <div className="bg-neonPink/5 border border-neonPink/20 p-4 rounded flex gap-3 items-start">
            <div className="bg-neonPink text-white text-[10px] font-bold px-1 rounded mt-1">AI</div>
            <p className="text-sm text-slate-200 italic">"{activeTournament.hype_message}"</p>
          </div>
        )}

        <div className="flex gap-2">
            {!isJoined ? (
              <Button fullWidth icon={Swords} onClick={handleJoin} isLoading={loading}>Join Now</Button>
            ) : (
              <Button fullWidth variant="secondary" disabled>Joined</Button>
            )}
            <Button variant="secondary" icon={Trophy}>Spectate</Button>
        </div>

        <Card title="Player Lobby">
           <div className="space-y-2">
              {activeTournament.players.map((pid, idx) => (
                <div key={idx} className="flex items-center justify-between p-2 bg-slate-800/50 rounded hover:bg-slate-800 transition">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-slate-600 overflow-hidden">
                       <img src={`https://picsum.photos/seed/${pid}/100`} alt="avatar" />
                    </div>
                    <span className="text-white text-sm">{pid === user?.id ? 'You' : `Player_${pid.slice(0,4)}`}</span>
                  </div>
                  <Badge type="info">DIAMOND</Badge>
                </div>
              ))}
              {activeTournament.players.length === 0 && (
                <div className="text-center py-2 text-slate-500 text-sm">Waiting for first player...</div>
              )}
           </div>
        </Card>
      </div>
    );
  };

  const WalletView = () => {
    const [transactions, setTransactions] = useState<Transaction[]>([]);
    const [tLoading, setTLoading] = useState(false);
    const [showTopUp, setShowTopUp] = useState(false);
    const [topUpAmount, setTopUpAmount] = useState(100);
    const [utrNumber, setUtrNumber] = useState('');

    useEffect(() => {
      fetchTransactions();
    }, []);

    const fetchTransactions = async () => {
      if (user?.id.startsWith('guest-')) {
        setTransactions([
           { id: 'g1', type: 'topup', amount: 1000, status: 'success', date: new Date().toLocaleDateString() }
        ]);
        return;
      }
      setTLoading(true);
      const { data } = await supabase
        .from('transactions')
        .select('*')
        .eq('user_id', user?.id)
        .order('created_at', { ascending: false });
      
      if (data) {
        setTransactions(data.map((t: any) => ({
          id: t.id,
          type: t.type,
          amount: t.amount,
          status: t.status === 'success' ? 'success' : 'pending',
          date: new Date(t.created_at).toLocaleDateString()
        })));
      }
      setTLoading(false);
    };

    const handleTopUpSubmit = async () => {
      if(!user) return;
      if(!utrNumber) {
        alert("Please enter the UTR/Transaction ID");
        return;
      }
      
      const coins = topUpAmount; // 1 INR = 1 Coin

      if (user.id.startsWith('guest-')) {
        setUser({ ...user, wallet_balance: user.wallet_balance + coins });
        setShowTopUp(false);
        alert("Guest top-up successful!");
        return;
      }

      setTLoading(true);
      // Create transaction record
      const { error } = await supabase.from('transactions').insert({
        user_id: user.id,
        type: 'topup',
        amount: coins,
        status: 'success' // Auto-approve for demo, usually 'pending' for admin verification
      });

      if (!error) {
        // Update wallet balance
        await supabase.from('profiles').update({ wallet_balance: user.wallet_balance + coins }).eq('id', user.id);
        setUser({ ...user, wallet_balance: user.wallet_balance + coins });
        fetchTransactions();
        setShowTopUp(false);
        setUtrNumber('');
      } else {
        alert("Transaction failed to record.");
      }
      setTLoading(false);
    };

    // UPI Details
    const upiId = "mesramsaisuryaa@oksbi";
    const upiName = "Sai Surya Mesram";
    // Construct UPI Link for mobile apps
    const upiLink = `upi://pay?pa=${upiId}&pn=${encodeURIComponent(upiName)}&am=${topUpAmount}&cu=INR&tn=LootZoneTopUp`;
    // QR Code API
    const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(upiLink)}`;

    const TopUpModal = () => (
      <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
        <div className="bg-surface border border-slate-700 w-full max-w-md rounded-lg p-6 relative animate-in fade-in zoom-in duration-300">
          <button onClick={() => setShowTopUp(false)} className="absolute top-4 right-4 text-slate-400 hover:text-white">
            <X size={24} />
          </button>
          
          <h3 className="text-xl font-display font-bold text-white mb-4 flex items-center gap-2">
            Top Up Flame Coins <Flame className="text-neonPink fill-neonPink" />
          </h3>

          <div className="space-y-4">
            <div>
              <label className="text-slate-400 text-sm mb-2 block">Enter Amount (INR)</label>
              <div className="relative">
                <span className="absolute left-3 top-3 text-slate-500">₹</span>
                <input 
                  type="number" 
                  value={topUpAmount}
                  onChange={(e) => setTopUpAmount(Number(e.target.value))}
                  className="w-full bg-slate-900 border border-slate-700 rounded p-3 pl-8 text-white focus:border-neonCyan outline-none"
                />
              </div>
              <div className="text-right text-xs text-neonCyan mt-1">You receive: 🔥 {topUpAmount} Coins</div>
            </div>

            <div className="bg-white p-4 rounded-lg flex flex-col items-center justify-center">
              <img src={qrCodeUrl} alt="Scan to Pay" className="w-48 h-48" />
              <div className="text-slate-900 font-bold mt-2 text-sm">{upiId}</div>
              <div className="text-slate-500 text-xs">Scan with GPay / PhonePe / Paytm</div>
            </div>

            <a href={upiLink} className="block w-full">
              <Button fullWidth variant="secondary" icon={Zap}>Pay via UPI App</Button>
            </a>

            <div>
               <label className="text-slate-400 text-sm mb-2 block">Transaction ID (UTR)</label>
               <input 
                  type="text"
                  placeholder="Enter 12-digit UTR"
                  value={utrNumber}
                  onChange={(e) => setUtrNumber(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded p-3 text-white focus:border-neonCyan outline-none"
                />
            </div>

            <Button fullWidth onClick={handleTopUpSubmit} disabled={!utrNumber}>
              Verify & Add Coins
            </Button>
          </div>
        </div>
      </div>
    );

    return (
      <div className="p-4 pb-20 max-w-md mx-auto space-y-6 relative">
        {showTopUp && <TopUpModal />}
        
        <Button variant="ghost" onClick={() => setView('home')} className="pl-0">← Back</Button>
        <h2 className="text-2xl font-display text-white">The Vault</h2>
        
        <div className="bg-gradient-to-r from-slate-900 to-slate-800 p-6 rounded-lg border border-slate-700 shadow-xl relative overflow-hidden">
          <div className="absolute -right-10 -top-10 w-40 h-40 bg-neonCyan blur-[80px] opacity-20"></div>
          <div className="relative z-10">
            <div className="text-slate-400 text-sm mb-1 uppercase tracking-widest">Coin Balance</div>
            <div className="text-4xl font-display font-bold text-white mb-6 flex items-center gap-2">
              <Flame className="text-neonPink fill-neonPink" size={32} />
              {user?.wallet_balance.toFixed(0)}
            </div>
            <div className="flex gap-3">
              <Button fullWidth icon={Plus} className="h-10 text-sm" onClick={() => setShowTopUp(true)}>Buy Coins</Button>
              <Button variant="secondary" fullWidth icon={DollarSign} className="h-10 text-sm">Withdraw</Button>
            </div>
          </div>
        </div>

        <Card title="Recent Transactions">
          {tLoading ? (
            <div className="text-center text-slate-500 py-4">Loading history...</div>
          ) : (
            <div className="space-y-2">
              {transactions.length === 0 && <div className="text-slate-500 text-center text-sm py-4">No recent transactions.</div>}
              {transactions.map(t => (
                <div key={t.id} className="flex justify-between items-center p-3 bg-slate-800/50 rounded border border-slate-700">
                  <div className="flex items-center gap-3">
                    <div className={`p-2 rounded-full ${t.type === 'topup' || t.type === 'payout' ? 'bg-green-500/10 text-green-400' : 'bg-red-500/10 text-red-400'}`}>
                      {t.type === 'topup' ? <Plus size={14} /> : <History size={14} />}
                    </div>
                    <div>
                      <div className="text-white text-sm capitalize font-bold">{t.type}</div>
                      <div className="text-xs text-slate-500">{t.date}</div>
                    </div>
                  </div>
                  <div className={`font-mono flex items-center gap-1 ${t.type === 'topup' || t.type === 'payout' ? 'text-green-400' : 'text-white'}`}>
                    {t.type === 'topup' || t.type === 'payout' ? '+' : '-'} <Flame size={12}/> {t.amount}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    );
  };

  const AdminView = () => {
    // Mock Data for charts for now as we don't have enough real data seeded
    const activityData = [
      { name: 'Mon', matches: 4 },
      { name: 'Tue', matches: 3 },
      { name: 'Wed', matches: 7 },
      { name: 'Thu', matches: 5 },
      { name: 'Fri', matches: 12 },
      { name: 'Sat', matches: 18 },
      { name: 'Sun', matches: 15 },
    ];

    return (
      <div className="p-4 pb-20 max-w-6xl mx-auto space-y-6">
        <div className="flex justify-between items-center">
          <h2 className="text-2xl font-display text-white">Command Center</h2>
          <Button variant="secondary" onClick={() => setView('home')}>Exit Admin</Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <StatCard label="Active Users" value="1,204" trend="+12% this week" />
          <StatCard label="Pending Disputes" value="3" trend="Needs attention" />
          <StatCard label="Revenue (24h)" value="🔥 12.5k" trend="+5%" />
          <StatCard label="Server Load" value="45%" trend="Stable" />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card title="Match Velocity">
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={activityData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                  <XAxis dataKey="name" stroke="#94a3b8" />
                  <YAxis stroke="#94a3b8" />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#1e293b', borderColor: '#334155', color: '#fff' }} 
                    itemStyle={{ color: '#00e5ff' }}
                  />
                  <Bar dataKey="matches" fill="#ff0055" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card title="Anti-Cheat Flags">
            <div className="space-y-3">
              {[
                { user: 'xX_Slayer_Xx', reason: 'Abnormal Headshot % (98%)', confidence: 'High' },
                { user: 'GhostWalker', reason: 'Movement Speed Exceeded', confidence: 'Medium' }
              ].map((flag, i) => (
                <div key={i} className="flex justify-between items-center p-3 bg-red-500/10 border border-red-500/30 rounded">
                  <div>
                    <div className="text-white font-bold text-sm">{flag.user}</div>
                    <div className="text-xs text-red-300">{flag.reason}</div>
                  </div>
                  <div className="text-right">
                    <Badge type="error">{flag.confidence}</Badge>
                    <button className="text-xs text-slate-400 hover:text-white block mt-1 underline">Investigate</button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    );
  };

  // --- Layout Render ---

  // Views without Layout
  if (view === 'splash' || view === 'auth' || view === 'complete-profile' || view === 'verification') {
    return (
      <>
        {view === 'splash' && <SplashView />}
        {view === 'auth' && <AuthView />}
        {view === 'complete-profile' && <CompleteProfileView />}
        {view === 'verification' && <VerificationView />}
      </>
    );
  }

  // Main Layout
  return (
    <div className="min-h-screen bg-background text-slate-200 font-body relative">
      {/* Mobile Header */}
      <div className="sticky top-0 z-50 bg-background/90 backdrop-blur-md border-b border-slate-800 p-4 flex justify-between items-center">
        <div className="flex items-center gap-2" onClick={() => setView('home')}>
          <div className="w-8 h-8 bg-neonPink rounded-full animate-pulse"></div>
          <h1 className="font-display font-bold text-xl text-white tracking-wider cursor-pointer">LOOTZONE</h1>
        </div>
        <div className="flex gap-4">
          <Bell size={24} className="text-slate-400 hover:text-white cursor-pointer" />
          <Menu size={24} className="text-slate-400 hover:text-white cursor-pointer md:hidden" onClick={() => setShowMobileMenu(!showMobileMenu)} />
        </div>
      </div>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto min-h-[85vh]">
        {renderView()}
      </main>

      {/* Mobile Bottom Nav */}
      <nav className="fixed bottom-0 w-full bg-surface border-t border-slate-800 p-3 flex justify-around items-center z-50 md:hidden">
        <div onClick={() => setView('home')} className={`flex flex-col items-center gap-1 ${view === 'home' ? 'text-neonCyan' : 'text-slate-500'}`}>
          <Trophy size={20} />
          <span className="text-[10px] uppercase">Lobby</span>
        </div>
        <div onClick={() => setView('create-tournament')} className="flex flex-col items-center gap-1 -mt-8">
           <div className="bg-neonPink p-3 rounded-full shadow-[0_0_15px_#ff0055]">
             <Plus size={24} className="text-white" />
           </div>
        </div>
        <div onClick={() => setView('wallet')} className={`flex flex-col items-center gap-1 ${view === 'wallet' ? 'text-neonCyan' : 'text-slate-500'}`}>
          <Wallet size={20} />
          <span className="text-[10px] uppercase">Vault</span>
        </div>
      </nav>

      {/* Desktop Sidebar */}
      <div className={`fixed inset-y-0 right-0 w-64 bg-surface transform transition-transform duration-300 z-50 p-6 border-l border-slate-700 ${showMobileMenu ? 'translate-x-0' : 'translate-x-full'}`}>
        <div className="flex justify-between items-center mb-8">
          <h3 className="font-display font-bold text-lg">Menu</h3>
          <LogOut size={20} onClick={() => setShowMobileMenu(false)} className="cursor-pointer" />
        </div>
        <div className="space-y-4">
          <div className="flex items-center gap-3 p-2 bg-slate-800 rounded">
            <img src={user?.avatarUrl} className="w-10 h-10 rounded bg-slate-600" />
            <div>
              <div className="text-white font-bold max-w-[150px] truncate">{user?.name}</div>
              <div className="text-xs text-neonCyan">{user?.verified_rank || 'Unverified'}</div>
            </div>
          </div>
          <button onClick={() => { setView('admin'); setShowMobileMenu(false); }} className="w-full text-left py-2 px-3 text-slate-300 hover:bg-slate-800 rounded flex items-center gap-2">
            <ShieldAlert size={16}/> Admin Panel
          </button>
          <button onClick={handleLogout} className="w-full text-left py-2 px-3 text-red-400 hover:bg-slate-800 rounded flex items-center gap-2">
            <LogOut size={16}/> Logout
          </button>
        </div>
      </div>
    </div>
  );

  function renderView() {
    switch(view) {
      case 'home': return <HomeView />;
      case 'create-tournament': return <CreateTournamentView />;
      case 'tournament-detail': return <TournamentDetailView />;
      case 'wallet': return <WalletView />;
      case 'admin': return <AdminView />;
      default: return <HomeView />;
    }
  }
};

export default App;
