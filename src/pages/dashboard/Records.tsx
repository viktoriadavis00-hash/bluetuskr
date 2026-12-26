import { useEffect, useState, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import { loadSubmissions, getGroupSubmissions, getPendingProduct, clearPendingProduct, addSubmission, getTaskSetProfitRangeError, type ProductSubmissionRecord } from '@/lib/submissionStore';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Star, DollarSign, Package, Clock } from 'lucide-react';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { creditReferrerCloud, fetchProfile, releaseOnHoldFundsToBalance, updateProfile, type ProfileData } from '@/lib/profileStore';
import { MEMBERSHIP_LIMITS } from '@/types/membership';

export default function Records() {
  const { user } = useAuth();
  const [showPendingDialog, setShowPendingDialog] = useState(false);
  const [userRating, setUserRating] = useState(0);
  const [userReview, setUserReview] = useState('');
  const [cloudProfile, setCloudProfile] = useState<ProfileData | null>(null);
  const [submissions, setSubmissions] = useState<ProductSubmissionRecord[]>([]);
  const [, forceUpdate] = useState(0);
  const navigate = useNavigate();

  const loadData = useCallback(async () => {
    if (!user) return;
    const profile = await fetchProfile(user.id);
    if (profile) setCloudProfile(profile);
    const allSubs = await loadSubmissions(user.id);
    setSubmissions(allSubs.filter(s => !/^Admin Earnings (Adjustment|Deduction)$/.test(s.productName)));
  }, [user]);

  useEffect(() => {
    loadData();

    if (!user) return;
    const channel = supabase
      .channel(`records-profile-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles', filter: `user_id=eq.${user.id}` }, () => {
        loadData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'submissions', filter: `user_id=eq.${user.id}` }, () => {
        loadData();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, loadData]);

  if (!user) return null;

  const totalEarnings = submissions.reduce((sum, s) => sum + s.profit, 0);
  const pendingProduct = getPendingProduct(user.id);

  const currentBalance = cloudProfile?.balance ?? 0;
  const hasNegativeBalance = currentBalance < 0;
  const negativeCleared = cloudProfile?.negative_cleared ?? false;

  const handleSubmitPending = async () => {
    if (!pendingProduct) return;

    // If balance is negative and admin hasn't cleared it, redirect to deposit
    if (hasNegativeBalance && !negativeCleared) {
      navigate('/dashboard/wallet');
      return;
    }

    await loadSubmissions(user.id);
    const membership = cloudProfile?.membership ?? user.membership;
    const profitRangeError = getTaskSetProfitRangeError({
      previousSubmissions: getGroupSubmissions(user.id, pendingProduct.group),
      currentProfit: pendingProduct.profit,
      currentIsPremium: pendingProduct.isPremium,
      membership,
      submissionLimit: MEMBERSHIP_LIMITS[membership],
    });
    if (profitRangeError) {
      toast.error(profitRangeError, { duration: 8000 });
      return;
    }

    const saved = await addSubmission({
      id: Date.now().toString() + Math.random().toString(36).slice(2, 6),
      userId: user.id,
      productName: pendingProduct.productName,
      productImage: pendingProduct.productImage,
      cost: pendingProduct.cost,
      commission: pendingProduct.commission,
      profit: pendingProduct.profit,
      rating: userRating || undefined,
      review: userReview || undefined,
      submittedAt: new Date().toISOString(),
      group: pendingProduct.group,
      isPremium: pendingProduct.isPremium,
    });
    if (!saved) {
      toast.error('Pending product could not be submitted. Your pending task and held funds were left unchanged.');
      return;
    }

    // If negative was cleared, on-hold was already returned to balance — only add profit
    if (negativeCleared) {
      await updateProfile(user.id, {
        balance: (cloudProfile?.balance ?? 0) + pendingProduct.profit,
        negative_cleared: false,
      });
    } else {
      await releaseOnHoldFundsToBalance(user.id, pendingProduct.profit);
    }
    if (cloudProfile?.referred_by) {
      await creditReferrerCloud(cloudProfile.referred_by, pendingProduct.profit);
    }

    clearPendingProduct(user.id);
    toast.success(`Pending product submitted! Earned $${pendingProduct.profit.toFixed(2)}`);
    setShowPendingDialog(false);
    setUserRating(0);
    setUserReview('');
    loadData();
  };

  const openPendingSubmit = () => {
    setUserRating(0);
    setUserReview('');
    setShowPendingDialog(true);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="font-display text-2xl font-bold">Submission Records</h1>
        <p className="text-muted-foreground text-sm mt-1">View all your product submissions</p>
      </div>

      {/* Summary Stats - 3 columns */}
      <div className="grid grid-cols-3 gap-3">
        <Card className="card-elevated">
          <CardContent className="pt-4 pb-4 text-center">
            <div className="flex items-center justify-center gap-1.5 mb-1">
              <Package className="h-4 w-4 text-primary" />
              <p className="text-[10px] font-bold uppercase tracking-wider text-primary">Total Submitted</p>
            </div>
            <p className="text-2xl font-black font-display">{submissions.length}</p>
          </CardContent>
        </Card>

        <Card className={`card-elevated ${pendingProduct ? 'border-amber-500/40' : ''}`}>
          <CardContent className="pt-4 pb-4 text-center">
            <div className="flex items-center justify-center gap-1.5 mb-1">
              <Clock className="h-4 w-4 text-amber-500" />
              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-500">Pending</p>
            </div>
            <p className="text-2xl font-black font-display text-amber-500">{pendingProduct ? 1 : 0}</p>
          </CardContent>
        </Card>

        <Card className="card-elevated">
          <CardContent className="pt-4 pb-4 text-center">
            <div className="flex items-center justify-center gap-1.5 mb-1">
              <DollarSign className="h-4 w-4 text-green-600" />
              <p className="text-[10px] font-bold uppercase tracking-wider text-green-600">Total Earned</p>
            </div>
            <p className="text-2xl font-black font-display text-green-600">${totalEarnings.toFixed(2)}</p>
          </CardContent>
        </Card>
      </div>

      {/* Pending Product Card - Tappable */}
      {pendingProduct && (
        <button onClick={openPendingSubmit} className="w-full text-left">
          <Card className="card-elevated border-amber-500/30 bg-amber-500/5 hover:bg-amber-500/10 transition-colors cursor-pointer">
            <CardContent className="p-3">
              <div className="flex items-center gap-2 mb-2">
                <Clock className="h-4 w-4 text-amber-500" />
                <p className="text-xs font-bold text-amber-600 uppercase">
                  {pendingProduct.isPremium && pendingProduct.secondProduct ? '🎁 Premium Combo - Tap to submit' : 'Pending - Tap to submit'}
                </p>
              </div>
              {pendingProduct.isPremium && pendingProduct.secondProduct ? (
                <div className="space-y-2">
                  <div className="flex gap-3">
                    <div className="flex-shrink-0 w-16 h-16 rounded-lg overflow-hidden border">
                      <img src={pendingProduct.productImage} alt="Product 1" className="w-full h-full object-cover" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-display text-sm font-bold line-clamp-1">{pendingProduct.productName.split(' + ')[0]}</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Cost: <span className="font-semibold text-foreground">${pendingProduct.cost.toFixed(2)}</span>
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-3">
                    <div className="flex-shrink-0 w-16 h-16 rounded-lg overflow-hidden border">
                      <img src={pendingProduct.secondProduct.image} alt="Product 2" className="w-full h-full object-cover" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-display text-sm font-bold line-clamp-1">{pendingProduct.secondProduct.name}</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Cost: <span className="font-semibold text-foreground">${pendingProduct.secondProduct.cost.toFixed(2)}</span>
                      </p>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground border-t pt-1">
                    Combined: <span className="font-semibold text-foreground">${(pendingProduct.cost + pendingProduct.secondProduct.cost).toFixed(2)}</span>
                    <span className="mx-1.5">•</span>
                    Profit: <span className="font-semibold text-green-600">${pendingProduct.profit.toFixed(2)}</span>
                  </p>
                  <p className="text-[10px] text-amber-600 font-medium">Tap to submit this premium combo</p>
                </div>
              ) : (
                <div className="flex gap-3">
                  <div className="flex-shrink-0 w-16 h-16 rounded-lg overflow-hidden border">
                    <img src={pendingProduct.productImage} alt={pendingProduct.productName} className="w-full h-full object-cover" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-display text-sm font-bold line-clamp-1">{pendingProduct.productName}</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Cost: <span className="font-semibold text-foreground">${pendingProduct.cost.toFixed(2)}</span>
                      <span className="mx-1.5">•</span>
                      Profit: <span className="font-semibold text-green-600">${pendingProduct.profit.toFixed(2)}</span>
                    </p>
                    <p className="text-[10px] text-amber-600 mt-1 font-medium">Tap to submit this product</p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </button>
      )}

      {/* Submissions List */}
      {submissions.length === 0 && !pendingProduct ? (
        <Card className="card-elevated">
          <CardContent className="py-12 text-center">
            <Package className="h-12 w-12 mx-auto text-muted-foreground/30 mb-3" />
            <p className="text-muted-foreground">No submissions yet. Start submitting tasks!</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {submissions.map(sub => (
            <Card key={sub.id} className="card-elevated overflow-hidden">
              <CardContent className="p-0">
                <div className="flex gap-3 p-3">
                  <div className="flex-shrink-0 w-20 h-20 rounded-lg overflow-hidden border">
                    <img src={sub.productImage} alt={sub.productName} className="w-full h-full object-cover" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display text-sm font-bold line-clamp-1">{sub.productName}</h3>
                      {sub.isPremium && (
                        <Badge className="bg-amber-500 text-white text-[9px] shrink-0">Premium</Badge>
                      )}
                    </div>
                    <div className="mt-1 space-y-0.5">
                      <p className="text-xs text-muted-foreground">
                        Cost: <span className="font-semibold text-foreground">${sub.cost.toFixed(2)}</span>
                        <span className="mx-2">•</span>
                        Profit: <span className="font-semibold text-green-600">${sub.profit.toFixed(2)}</span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Commission: {sub.commission}%
                        <span className="mx-2">•</span>
                        Group: {sub.group}
                      </p>
                    </div>
                    {sub.rating && (
                      <div className="flex items-center gap-0.5 mt-1">
                        {[1, 2, 3, 4, 5].map(s => (
                          <Star key={s} className={`h-3 w-3 ${s <= sub.rating! ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/20'}`} />
                        ))}
                      </div>
                    )}
                    {sub.review && (
                      <p className="text-[11px] text-muted-foreground mt-1 line-clamp-2 italic">"{sub.review}"</p>
                    )}
                    <p className="text-[10px] text-muted-foreground mt-1">
                      {new Date(sub.submittedAt).toLocaleString()}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Pending Submission Dialog */}
      <Dialog open={showPendingDialog} onOpenChange={setShowPendingDialog}>
        <DialogContent className="w-[100vw] h-[100vh] max-w-[100vw] max-h-[100vh] sm:w-full sm:max-w-lg sm:h-auto sm:max-h-[95vh] p-0 overflow-y-auto bg-background border-0 sm:border sm:rounded-lg rounded-none" aria-describedby={undefined}>
          <DialogTitle className="sr-only">Pending Product Submission</DialogTitle>
          {pendingProduct && (
            <div className="text-center">
              {pendingProduct.isPremium && pendingProduct.secondProduct ? (
                <>
                  <div className="bg-amber-500/10 border-b border-amber-500/20 px-5 py-2">
                    <p className="text-xs font-bold text-amber-600 uppercase tracking-wider">🎁 Premium Combo - Pending</p>
                  </div>
                  <h2 className="font-display text-base font-bold pt-4 px-5">
                    {pendingProduct.productName.split(' + ')[0]} + {pendingProduct.secondProduct.name}
                  </h2>

                  {/* Product 1 */}
                  <div className="px-5 pt-3">
                    <div className="flex items-start gap-3">
                      <div className="rounded-xl overflow-hidden border shadow-md w-24 h-24 flex-shrink-0">
                        <img src={pendingProduct.productImage} alt="Product 1" className="w-full h-full object-cover" />
                      </div>
                      <div className="text-left space-y-1 pt-1 flex-1 min-w-0">
                        <p className="text-sm font-semibold truncate">{pendingProduct.productName.split(' + ')[0]}</p>
                        <p className="text-sm text-muted-foreground">
                          Cost: <span className="font-bold text-foreground">${pendingProduct.cost.toFixed(2)}</span>
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Product 2 */}
                  <div className="px-5 pt-3">
                    <div className="flex items-start gap-3">
                      <div className="rounded-xl overflow-hidden border shadow-md w-24 h-24 flex-shrink-0">
                        <img src={pendingProduct.secondProduct.image} alt="Product 2" className="w-full h-full object-cover" />
                      </div>
                      <div className="text-left space-y-1 pt-1 flex-1 min-w-0">
                        <p className="text-sm font-semibold truncate">{pendingProduct.secondProduct.name}</p>
                        <p className="text-sm text-muted-foreground">
                          Cost: <span className="font-bold text-foreground">${pendingProduct.secondProduct.cost.toFixed(2)}</span>
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Combined details */}
                  <div className="px-5 pt-3 pb-2 space-y-1">
                    <div className="border-t pt-3 space-y-1">
                      <p className="text-sm text-muted-foreground">
                        Combined Cost: <span className="font-bold text-foreground">${(pendingProduct.cost + pendingProduct.secondProduct.cost).toFixed(2)}</span>
                      </p>
                      <p className="text-sm text-muted-foreground">
                        Profit: <span className="font-bold text-green-600">${pendingProduct.profit.toFixed(2)}</span>
                      </p>
                      <p className="text-sm text-muted-foreground">
                        Commission: <span className="font-bold text-foreground">{pendingProduct.commission}%</span>
                      </p>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="bg-amber-500/10 border-b border-amber-500/20 px-5 py-2">
                    <p className="text-xs font-bold text-amber-600 uppercase tracking-wider">⚠ Pending Product</p>
                  </div>
                  <h2 className="font-display text-lg font-bold pt-5 px-5">{pendingProduct.productName}</h2>
                  <div className="px-8 py-4">
                    <div className="rounded-xl overflow-hidden border shadow-md mx-auto max-w-[200px]">
                      <img src={pendingProduct.productImage} alt={pendingProduct.productName} className="w-full h-48 object-cover" />
                    </div>
                  </div>
                  <div className="space-y-1 px-5 pb-3">
                    <p className="text-sm text-muted-foreground">
                      Cost: <span className="font-bold text-foreground">${pendingProduct.cost.toFixed(2)}</span>
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Profit: <span className="font-bold text-green-600">${pendingProduct.profit.toFixed(2)}</span>
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Commission: <span className="font-bold text-foreground">{pendingProduct.commission}%</span>
                    </p>
                  </div>
                </>
              )}

              <div className="border-t mx-5" />
              <div className="px-5 pt-3 pb-2">
                <p className="text-sm text-muted-foreground mb-2">Rating (optional):</p>
                <div className="flex justify-center gap-1">
                  {[1, 2, 3, 4, 5].map(star => (
                    <button key={star} onClick={() => setUserRating(prev => prev === star ? 0 : star)} className="focus:outline-none">
                      <Star className={`h-7 w-7 transition-colors ${star <= userRating ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/30'}`} />
                    </button>
                  ))}
                </div>
              </div>
              <div className="px-5 pb-4">
                <p className="text-sm text-muted-foreground mb-2">Review (optional):</p>
                <Textarea value={userReview} onChange={e => setUserReview(e.target.value)} placeholder="Share your thoughts..." className="text-sm min-h-[60px]" />
              </div>
              <div className="px-5 pb-5">
                {hasNegativeBalance && !negativeCleared ? (
                  <>
                    <p className="text-sm font-bold text-destructive mb-3">
                      Negative Balance: -${Math.abs(currentBalance).toFixed(2)}
                    </p>
                    <Button onClick={handleSubmitPending} className="w-full font-bold font-display text-sm py-3 bg-amber-500 hover:bg-amber-600 text-white">
                      Deposit
                    </Button>
                  </>
                ) : (
                  <Button onClick={handleSubmitPending} className="w-full font-bold font-display text-sm py-3">
                    Submit Task
                  </Button>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
