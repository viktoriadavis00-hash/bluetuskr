import { useState, useRef, useEffect } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { supabase } from '@/integrations/supabase/client';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { MEMBERSHIP_LABELS, MEMBERSHIP_LIMITS, TASK_PROFIT_RANGES, type MembershipLevel } from '@/types/membership';
import { Plus, Trash2, Package, Image as ImageIcon, Edit, Users, Upload, X, Lock, Unlock } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { hasSuperAdminAccess } from '@/lib/userStore';
import { fetchPlatformSetting, savePlatformSetting, subscribePlatformSetting } from '@/lib/platformStateStore';
import { getShuffledBundledWarehouseProductPhotos, getWarehouseProductPhoto } from '@/lib/warehouseProductPhotos';

async function uploadProductImage(file: File): Promise<string | null> {
  if (!file.type.startsWith('image/')) { toast.error('Please upload an image file'); return null; }
  if (file.size > 10 * 1024 * 1024) { toast.error('Image must be under 10MB'); return null; }
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
  const path = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
  const { error } = await supabase.storage
    .from('warehouse-products')
    .upload(path, file, { cacheControl: '31536000', upsert: false, contentType: file.type });
  if (error) { toast.error('Upload failed: ' + error.message); return null; }
  return supabase.storage.from('warehouse-products').getPublicUrl(path).data.publicUrl;
}

interface Product {
  id: string;
  name: string;
  image: string;
  price: number;
  description: string;
  commission: number;
  assigned: number;
  total: number;
}

export interface PremiumProduct {
  id: string;
  name: string;
  image: string;
  price: number;
  commission: number;
  description: string;
  // Second product in the combo
  name2: string;
  image2: string;
  price2: number;
}

type GroupProducts = Product[];
type DayData = { a: GroupProducts; b: GroupProducts };
type WarehouseData = Record<MembershipLevel, Record<number, DayData>>;
type PremiumWarehouseData = Record<MembershipLevel, PremiumProduct[]>;

const levels: MembershipLevel[] = ['trial', 'normal', 'silver', 'gold', 'platinum', 'diamond'];

// Level-specific unique products organized by real-world categories
// Categories: Smartphones & Accessories, Consumer Electronics, Footwear, Men's Clothing, Women's Clothing,
// Kitchen & Dining, Home Appliances, Sports & Fitness, Toys & Kids, Beauty & Personal Care,
// Bags & Luggage, Jewelry & Watches, Home & Garden, Pet Supplies, Books & Office, Tools & Hardware,
// Baby Clothing, Health & Medical, Gifts & Crafts, Automotive, Furniture, Lights & Lighting

const normalProducts: { name: string; price: number; desc: string; img: string }[] = [
  // Smartphones & Accessories
  { name: 'Phone Silicone Case', price: 12, desc: 'Shockproof silicone phone case, multiple colors.', img: 'https://images.unsplash.com/photo-1601784551446-20c9e07cdbdb?w=400&h=400&fit=crop' },
  { name: 'USB-C Charging Cable', price: 10, desc: 'Braided nylon USB-C fast charging cable 2m.', img: 'https://images.unsplash.com/photo-1583863788434-e58a36330cf0?w=400&h=400&fit=crop' },
  // Consumer Electronics
  { name: 'Wireless Mouse', price: 18, desc: 'Ergonomic wireless optical mouse with USB receiver.', img: 'https://images.unsplash.com/photo-1527864550417-7fd91fc51a46?w=400&h=400&fit=crop' },
  { name: 'LED Desk Lamp', price: 25, desc: 'Adjustable brightness LED desk lamp with USB port.', img: 'https://images.unsplash.com/photo-1507473885765-e6ed057ab6fe?w=400&h=400&fit=crop' },
  // Footwear
  { name: 'Canvas Sneakers', price: 28, desc: 'Classic canvas lace-up sneakers, unisex.', img: 'https://images.unsplash.com/photo-1525966222134-fcfa99b8ae77?w=400&h=400&fit=crop' },
  { name: 'Rubber Flip Flops', price: 12, desc: 'Comfortable rubber flip flops for beach and casual wear.', img: 'https://images.unsplash.com/photo-1603487742131-4160ec999306?w=400&h=400&fit=crop' },
  // Men's Clothing
  { name: 'Cotton Polo Shirt', price: 22, desc: 'Classic fit cotton polo shirt in solid colors.', img: 'https://images.unsplash.com/photo-1625910513413-5fc42fa37e53?w=400&h=400&fit=crop' },
  { name: 'Denim Jeans Straight', price: 35, desc: 'Straight fit blue denim jeans, all sizes.', img: 'https://images.unsplash.com/photo-1542272604-787c3835535d?w=400&h=400&fit=crop' },
  // Women's Clothing
  { name: 'Floral Summer Dress', price: 30, desc: 'Lightweight floral print summer midi dress.', img: 'https://images.unsplash.com/photo-1572804013309-59a88b7e92f1?w=400&h=400&fit=crop' },
  { name: 'Knit Cardigan', price: 32, desc: 'Soft knit button-front cardigan sweater.', img: 'https://images.unsplash.com/photo-1434389677669-e08b4cac3105?w=400&h=400&fit=crop' },
  // Kitchen & Dining
  { name: 'Ceramic Coffee Mug Set', price: 18, desc: 'Set of 4 handcrafted ceramic coffee mugs.', img: 'https://images.unsplash.com/photo-1514228742587-6b1558fcca3d?w=400&h=400&fit=crop' },
  { name: 'Bamboo Cutting Board', price: 15, desc: 'Premium bamboo cutting board with juice groove.', img: 'https://images.unsplash.com/photo-1594226801341-41427b4e5c22?w=400&h=400&fit=crop' },
  { name: 'Stainless Steel Thermos', price: 20, desc: 'Double-wall insulated thermos flask 500ml.', img: 'https://images.unsplash.com/photo-1602143407151-7111542de6e8?w=400&h=400&fit=crop' },
  // Home Appliances
  { name: 'Electric Kettle 1.7L', price: 28, desc: 'Rapid boil stainless steel electric kettle.', img: 'https://images.unsplash.com/photo-1585687433141-4c1d1e3e5c69?w=400&h=400&fit=crop' },
  { name: 'Handheld Vacuum', price: 40, desc: 'Cordless handheld vacuum cleaner for car and home.', img: 'https://images.unsplash.com/photo-1558618666-fcd25c85f82e?w=400&h=400&fit=crop' },
  // Sports & Fitness
  { name: 'Yoga Mat 6mm', price: 20, desc: 'Non-slip TPE yoga mat with carrying strap.', img: 'https://images.unsplash.com/photo-1601925260368-ae2f83cf8b7f?w=400&h=400&fit=crop' },
  { name: 'Jump Rope Digital', price: 15, desc: 'Digital counter skipping rope, adjustable length.', img: 'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?w=400&h=400&fit=crop' },
  { name: 'Resistance Bands Set', price: 18, desc: 'Set of 5 latex resistance bands with handles.', img: 'https://images.unsplash.com/photo-1598289431512-b97b0917affc?w=400&h=400&fit=crop' },
  // Toys & Kids
  { name: 'Building Blocks 200pc', price: 25, desc: 'Colorful building blocks set for ages 3+.', img: 'https://images.unsplash.com/photo-1596461404969-9ae70f2830c1?w=400&h=400&fit=crop' },
  { name: 'Plush Teddy Bear', price: 18, desc: 'Soft 12-inch plush teddy bear, hypoallergenic.', img: 'https://images.unsplash.com/photo-1559715541-5daf8a0296d0?w=400&h=400&fit=crop' },
  // Beauty & Personal Care
  { name: 'Facial Moisturizer', price: 16, desc: 'Daily hydrating facial moisturizer 100ml.', img: 'https://images.unsplash.com/photo-1556228578-0d85b1a4d571?w=400&h=400&fit=crop' },
  { name: 'Hair Brush Set', price: 14, desc: 'Detangling hair brush set with wide and fine combs.', img: 'https://images.unsplash.com/photo-1522338242992-e1a54571a9ee?w=400&h=400&fit=crop' },
  // Pet Supplies
  { name: 'Dog Chew Toy', price: 10, desc: 'Durable rubber chew toy for small to medium dogs.', img: 'https://images.unsplash.com/photo-1535930749574-1399327ce78f?w=400&h=400&fit=crop' },
  // Books & Office
  { name: 'Spiral Notebook A5', price: 10, desc: '200-page lined spiral notebook, hardcover.', img: 'https://images.unsplash.com/photo-1531346878377-a5be20888e57?w=400&h=400&fit=crop' },
  { name: 'Ballpoint Pen Set', price: 12, desc: 'Pack of 12 smooth-writing ballpoint pens.', img: 'https://images.unsplash.com/photo-1585336261022-680e295ce3fe?w=400&h=400&fit=crop' },
  // Gifts & Crafts
  { name: 'Scented Candle Trio', price: 22, desc: 'Set of 3 soy wax candles: vanilla, lavender, cedar.', img: 'https://images.unsplash.com/photo-1602607753832-2a04e93591ea?w=400&h=400&fit=crop' },
  // Baby Clothing
  { name: 'Baby Cotton Onesie', price: 14, desc: 'Soft organic cotton baby onesie, 0-12 months.', img: 'https://images.unsplash.com/photo-1522771739-7c2e131a27f1?w=400&h=400&fit=crop' },
  // Health & Medical
  { name: 'Digital Thermometer', price: 12, desc: 'Fast-read digital forehead thermometer.', img: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=400&h=400&fit=crop' },
  // Automotive
  { name: 'Car Phone Mount', price: 15, desc: 'Universal dashboard phone mount with 360° rotation.', img: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?w=400&h=400&fit=crop' },
  // Home & Garden
  { name: 'Indoor Plant Pot', price: 18, desc: 'Ceramic indoor plant pot with drainage saucer.', img: 'https://images.unsplash.com/photo-1459411552884-841db9b3cc2a?w=400&h=400&fit=crop' },
  { name: 'Garden Gloves Pair', price: 10, desc: 'Thorn-proof gardening gloves with grip coating.', img: 'https://images.unsplash.com/photo-1416879595882-3373a0480b5b?w=400&h=400&fit=crop' },
];

const silverProducts: { name: string; price: number; desc: string; img: string }[] = [
  // Consumer Electronics
  { name: 'Bluetooth Speaker', price: 65, desc: 'Waterproof portable speaker with 360° sound, 12hr battery.', img: 'https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?w=400&h=400&fit=crop' },
  { name: 'Wireless Earbuds', price: 79, desc: 'Bluetooth 5.3 earbuds with ANC and 30hr case battery.', img: 'https://images.unsplash.com/photo-1590658268037-6bf12f032f55?w=400&h=400&fit=crop' },
  { name: 'Webcam HD 1080p', price: 58, desc: 'Full HD webcam with auto-focus and built-in mic.', img: 'https://images.unsplash.com/photo-1587826080692-f439cd0b70da?w=400&h=400&fit=crop' },
  { name: 'Mechanical Keyboard', price: 78, desc: 'Hot-swappable mechanical keyboard with RGB backlight.', img: 'https://images.unsplash.com/photo-1618384887929-16ec33fab9ef?w=400&h=400&fit=crop' },
  // Smartphones & Accessories
  { name: 'Portable Power Bank', price: 55, desc: '20000mAh power bank with dual USB-C fast charging.', img: 'https://images.unsplash.com/photo-1609091839311-d5365f9ff1c5?w=400&h=400&fit=crop' },
  { name: 'Tablet Stand Adjustable', price: 52, desc: 'Aluminum adjustable stand for tablets and phones.', img: 'https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?w=400&h=400&fit=crop' },
  // Footwear
  { name: 'Running Sneakers', price: 120, desc: 'Lightweight breathable mesh running shoes.', img: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=400&h=400&fit=crop' },
  { name: 'Hiking Boots', price: 110, desc: 'Waterproof leather hiking boots with ankle support.', img: 'https://images.unsplash.com/photo-1520219306100-ec4afeeefe58?w=400&h=400&fit=crop' },
  // Men's Clothing
  { name: 'Denim Jacket', price: 89, desc: 'Vintage wash denim jacket with brass buttons.', img: 'https://images.unsplash.com/photo-1576995853123-5a10305d93c0?w=400&h=400&fit=crop' },
  // Women's Clothing
  { name: 'Silk Scarf', price: 55, desc: 'Hand-printed 100% silk scarf, floral pattern.', img: 'https://images.unsplash.com/photo-1584917865442-de89df76afd3?w=400&h=400&fit=crop' },
  // Kitchen & Dining
  { name: 'Air Fryer 5L', price: 85, desc: 'Digital air fryer with 8 preset cooking modes.', img: 'https://images.unsplash.com/photo-1648398677511-57bc4a259505?w=400&h=400&fit=crop' },
  { name: 'Blender Pro 1.5L', price: 65, desc: 'High-speed blender with 6 stainless steel blades.', img: 'https://images.unsplash.com/photo-1570222094114-d054a817e56b?w=400&h=400&fit=crop' },
  { name: 'Cookware Set 10pc', price: 95, desc: 'Non-stick ceramic cookware set with glass lids.', img: 'https://images.unsplash.com/photo-1585155770913-5f0b3a5a0b1e?w=400&h=400&fit=crop' },
  // Home Appliances
  { name: 'Robot Vacuum', price: 299, desc: 'Smart robot vacuum with app control and room mapping.', img: 'https://images.unsplash.com/photo-1558618666-fcd25c85f82e?w=400&h=400&fit=crop' },
  { name: 'Stand Mixer 5L', price: 320, desc: 'Professional stand mixer with stainless steel bowl.', img: 'https://images.unsplash.com/photo-1594631252845-29fc4cc8cde9?w=400&h=400&fit=crop' },
  // Sports & Fitness
  { name: 'Fitness Tracker Watch', price: 80, desc: 'Smart fitness band with heart rate and sleep tracking.', img: 'https://images.unsplash.com/photo-1575311373937-040b8e1fd5b6?w=400&h=400&fit=crop' },
  { name: 'Foam Roller', price: 52, desc: 'High-density EVA foam roller for muscle recovery.', img: 'https://images.unsplash.com/photo-1599058917212-d750089bc07e?w=400&h=400&fit=crop' },
  { name: 'Camping Sleeping Bag', price: 55, desc: 'Lightweight sleeping bag rated to 0°C.', img: 'https://images.unsplash.com/photo-1504280390367-361c6d9f38f4?w=400&h=400&fit=crop' },
  // Toys & Kids
  { name: 'RC Off-Road Car', price: 55, desc: 'High-speed remote control off-road vehicle.', img: 'https://images.unsplash.com/photo-1581235720704-06d3acfcb36f?w=400&h=400&fit=crop' },
  { name: 'Kids Bicycle 16"', price: 130, desc: '16-inch kids bike with training wheels and bell.', img: 'https://images.unsplash.com/photo-1532298229144-0ec0c57515c7?w=400&h=400&fit=crop' },
  { name: 'Wooden Dollhouse', price: 65, desc: 'Wooden dollhouse with furniture and 4 rooms.', img: 'https://images.unsplash.com/photo-1558060370-d644479cb6f7?w=400&h=400&fit=crop' },
  // Bags & Luggage
  { name: 'Travel Backpack 40L', price: 75, desc: 'Water-resistant 40L backpack with laptop sleeve.', img: 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=400&h=400&fit=crop' },
  { name: 'Leather Crossbody Bag', price: 150, desc: 'Genuine leather crossbody handbag with gold hardware.', img: 'https://images.unsplash.com/photo-1548036328-c9fa89d128fa?w=400&h=400&fit=crop' },
  // Jewelry & Watches
  { name: 'Sunglasses UV400', price: 65, desc: 'Polarized UV400 sunglasses, unisex aviator style.', img: 'https://images.unsplash.com/photo-1572635196237-14b3f281503f?w=400&h=400&fit=crop' },
  // Beauty & Personal Care
  { name: 'Electric Toothbrush', price: 55, desc: 'Sonic electric toothbrush with 4 replacement heads.', img: 'https://images.unsplash.com/photo-1559650656-5d1d361ad10e?w=400&h=400&fit=crop' },
  { name: 'Massage Gun', price: 150, desc: 'Percussion massage gun with 6 attachments.', img: 'https://images.unsplash.com/photo-1583394838336-acd977736f90?w=400&h=400&fit=crop' },
  // Baby & Kids Clothing
  { name: 'Baby Monitor WiFi', price: 88, desc: 'WiFi baby monitor with night vision and two-way audio.', img: 'https://images.unsplash.com/photo-1544367567-0f2fcb009e0b?w=400&h=400&fit=crop' },
  // Smart Home
  { name: 'Smart LED Bulbs 4pk', price: 52, desc: 'WiFi smart LED bulbs, color changing, voice control.', img: 'https://images.unsplash.com/photo-1558171813-01a8c8b4590e?w=400&h=400&fit=crop' },
  // Lights & Lighting
  { name: 'LED Strip Lights 5m', price: 55, desc: 'RGB LED strip lights with remote and app control.', img: 'https://images.unsplash.com/photo-1513506003901-1e6a229e2d15?w=400&h=400&fit=crop' },
  // Home & Garden
  { name: 'Air Purifier HEPA', price: 180, desc: 'HEPA air purifier for rooms up to 50sqm.', img: 'https://images.unsplash.com/photo-1585771724684-38269d6639fd?w=400&h=400&fit=crop' },
  // Tools & Hardware
  { name: 'Cordless Drill Set', price: 90, desc: '20V cordless drill with 30-piece bit set.', img: 'https://images.unsplash.com/photo-1504148455328-c376907d081c?w=400&h=400&fit=crop' },
  // Pet Supplies
  { name: 'Automatic Pet Feeder', price: 75, desc: 'Programmable automatic pet feeder with timer.', img: 'https://images.unsplash.com/photo-1601758228041-f3b2795255f1?w=400&h=400&fit=crop' },
  // Automotive
  { name: 'Dash Cam 4K', price: 130, desc: '4K dash camera with night vision and GPS logging.', img: 'https://images.unsplash.com/photo-1505740106531-4243f3831c78?w=400&h=400&fit=crop' },
  // Furniture
  { name: 'Ergonomic Office Chair', price: 250, desc: 'Mesh-back ergonomic office chair with lumbar support.', img: 'https://images.unsplash.com/photo-1592078615290-033ee584e267?w=400&h=400&fit=crop' },
  // Espresso & Coffee
  { name: 'Espresso Machine', price: 220, desc: 'Semi-automatic espresso machine with milk frother.', img: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=400&h=400&fit=crop' },
];

const goldProducts: { name: string; price: number; desc: string; img: string }[] = [
  // Consumer Electronics
  { name: 'Smart TV 55" 4K', price: 550, desc: '55-inch 4K UHD smart TV with HDR and streaming.', img: 'https://images.unsplash.com/photo-1593359677879-a4bb92f829d1?w=400&h=400&fit=crop' },
  { name: 'Laptop Ultrabook 14"', price: 600, desc: '14-inch ultrabook with 16GB RAM and 512GB SSD.', img: 'https://images.unsplash.com/photo-1496181133206-80ce9b88a853?w=400&h=400&fit=crop' },
  { name: 'Gaming Console', price: 499, desc: 'Next-gen gaming console with wireless controller.', img: 'https://images.unsplash.com/photo-1606144042614-b2417e99c4e3?w=400&h=400&fit=crop' },
  { name: 'VR Headset Standalone', price: 500, desc: 'Standalone VR headset with hand tracking.', img: 'https://images.unsplash.com/photo-1622979135225-d2ba269cf1ac?w=400&h=400&fit=crop' },
  { name: 'Noise Cancel Headphones', price: 280, desc: 'Over-ear wireless headphones with ANC, 40hr battery.', img: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=400&h=400&fit=crop' },
  // Cameras & Drones
  { name: 'DSLR Camera Kit', price: 450, desc: 'Entry-level DSLR with 18-55mm lens kit.', img: 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?w=400&h=400&fit=crop' },
  { name: 'Mirrorless Camera', price: 800, desc: 'Full-frame mirrorless camera body with 4K video.', img: 'https://images.unsplash.com/photo-1502920917128-1aa500764cbd?w=400&h=400&fit=crop' },
  { name: 'Camera Drone 4K', price: 650, desc: '4K drone with 30min flight time and GPS return.', img: 'https://images.unsplash.com/photo-1473968512647-3e447244af8f?w=400&h=400&fit=crop' },
  // Footwear
  { name: 'Designer Sneakers Ltd', price: 480, desc: 'Limited edition designer sneakers, genuine leather.', img: 'https://images.unsplash.com/photo-1549298916-b41d501d3772?w=400&h=400&fit=crop' },
  // Jewelry & Watches
  { name: 'Swiss Automatic Watch', price: 700, desc: 'Swiss movement automatic watch with sapphire crystal.', img: 'https://images.unsplash.com/photo-1524592094714-0f0654e20314?w=400&h=400&fit=crop' },
  // Kitchen & Dining
  { name: 'Smart Oven WiFi', price: 480, desc: 'Smart convection oven with app control and recipes.', img: 'https://images.unsplash.com/photo-1509281373149-e957c6296406?w=400&h=400&fit=crop' },
  { name: 'Coffee Machine Pro', price: 650, desc: 'Bean-to-cup automatic coffee machine with grinder.', img: 'https://images.unsplash.com/photo-1530549387789-4c1017266635?w=400&h=400&fit=crop' },
  { name: 'Wine Cooler 24-Bottle', price: 420, desc: 'Dual zone wine refrigerator with glass door.', img: 'https://images.unsplash.com/photo-1474722883778-792e7990302f?w=400&h=400&fit=crop' },
  // Home Appliances
  { name: 'Smart Refrigerator', price: 850, desc: 'Smart fridge with touchscreen display and WiFi.', img: 'https://images.unsplash.com/photo-1571175443880-49e1d25b2bc5?w=400&h=400&fit=crop' },
  { name: 'Washing Machine 8kg', price: 500, desc: 'Front-load washing machine with steam clean.', img: 'https://images.unsplash.com/photo-1626806787461-102c1bfaaea1?w=400&h=400&fit=crop' },
  // Sports & Fitness
  { name: 'Home Gym Bench', price: 420, desc: 'Adjustable weight bench with squat rack.', img: 'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=400&h=400&fit=crop' },
  { name: 'Treadmill Folding', price: 700, desc: 'Folding treadmill with incline and Bluetooth.', img: 'https://images.unsplash.com/photo-1576678927484-cc907957088c?w=400&h=400&fit=crop' },
  { name: 'Electric Scooter', price: 520, desc: 'Foldable electric scooter with 30km range.', img: 'https://images.unsplash.com/photo-1558981806-ec527fa84c39?w=400&h=400&fit=crop' },
  { name: 'Electric Skateboard', price: 250, desc: 'Motorized skateboard with 20km range and remote.', img: 'https://images.unsplash.com/photo-1547447134-cd3f5c716030?w=400&h=400&fit=crop' },
  // Smart Home
  { name: 'Home Security 4-Cam', price: 500, desc: '4-camera wireless security system with NVR.', img: 'https://images.unsplash.com/photo-1558002038-1055907df827?w=400&h=400&fit=crop' },
  { name: 'Smart Doorbell 2K', price: 400, desc: 'Video doorbell with 2K resolution and night vision.', img: 'https://images.unsplash.com/photo-1558618666-fcd25c85f82e?w=400&h=400&fit=crop' },
  // Musical Instruments
  { name: 'Electric Guitar Bundle', price: 550, desc: 'Solid body electric guitar with amplifier.', img: 'https://images.unsplash.com/photo-1550291652-6ea9114a47b1?w=400&h=400&fit=crop' },
  { name: 'Digital Piano 88-Key', price: 750, desc: '88-key weighted digital piano with stand and pedals.', img: 'https://images.unsplash.com/photo-1520523839897-bd0b52f945a0?w=400&h=400&fit=crop' },
  // Bags & Luggage
  { name: 'Luxury Luggage Set 3pc', price: 550, desc: '3-piece hardshell luggage set with TSA locks.', img: 'https://images.unsplash.com/photo-1565026057447-bc90a3dceb87?w=400&h=400&fit=crop' },
  // Home & Garden
  { name: 'Camping Tent 4-Person', price: 400, desc: '4-person waterproof dome tent with rain fly.', img: 'https://images.unsplash.com/photo-1504280390367-361c6d9f38f4?w=400&h=400&fit=crop' },
  { name: 'Portable Power Station', price: 750, desc: '1000Wh portable power station with solar input.', img: 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=400&h=400&fit=crop' },
  // Furniture
  { name: 'Standing Desk Motorized', price: 500, desc: 'Motorized sit-stand desk with memory presets.', img: 'https://images.unsplash.com/photo-1593642632559-0c6d3fc62b89?w=400&h=400&fit=crop' },
  // Cycling
  { name: 'Mountain Bike 27.5"', price: 600, desc: '27.5-inch aluminum mountain bike with disc brakes.', img: 'https://images.unsplash.com/photo-1571068316344-75bc76f77890?w=400&h=400&fit=crop' },
  // Desktop & Gaming
  { name: 'Desktop Gaming PC', price: 900, desc: 'Gaming PC with RTX graphics card and 32GB RAM.', img: 'https://images.unsplash.com/photo-1587831990711-23ca6441447b?w=400&h=400&fit=crop' },
  // Soundbar
  { name: 'Soundbar Dolby Atmos', price: 450, desc: 'Dolby Atmos soundbar with wireless subwoofer.', img: 'https://images.unsplash.com/photo-1545454675-3531b543be5d?w=400&h=400&fit=crop' },
  // Tablets
  { name: 'Tablet Pro 12.9"', price: 750, desc: '12.9-inch tablet with M-series chip and stylus support.', img: 'https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?w=400&h=400&fit=crop' },
  // Projectors
  { name: 'Projector 4K Home', price: 780, desc: 'Native 4K home projector with 3000 lumens.', img: 'https://images.unsplash.com/photo-1478720568477-152d9b164e26?w=400&h=400&fit=crop' },
  // Rowing
  { name: 'Rowing Machine Water', price: 850, desc: 'Water resistance rowing machine with digital monitor.', img: 'https://images.unsplash.com/photo-1503602642458-232111445657?w=400&h=400&fit=crop' },
  // Air Conditioning
  { name: 'Portable AC 12000BTU', price: 550, desc: '12000 BTU portable air conditioner with dehumidifier.', img: 'https://images.unsplash.com/photo-1585771724684-38269d6639fd?w=400&h=400&fit=crop' },
  // Printers
  { name: 'Color Laser Printer', price: 420, desc: 'All-in-one color laser printer with WiFi duplex.', img: 'https://images.unsplash.com/photo-1612815154858-60aa4c59eaa6?w=400&h=400&fit=crop' },
  // Outdoor
  { name: 'Kayak Recreational', price: 600, desc: 'Sit-on-top recreational kayak with paddle included.', img: 'https://images.unsplash.com/photo-1544551763-46a013bb70d5?w=400&h=400&fit=crop' },
  // Pellet Grill
  { name: 'Smart Pellet Grill', price: 650, desc: 'WiFi pellet grill with temperature control app.', img: 'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=400&h=400&fit=crop' },
  // E-Reader
  { name: 'E-Reader 10"', price: 400, desc: '10-inch e-reader with warm light and 64GB storage.', img: 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=400&h=400&fit=crop' },
  // Robot Mop
  { name: 'Robot Mop Self-Clean', price: 450, desc: 'Self-cleaning robot mop with auto docking station.', img: 'https://images.unsplash.com/photo-1567538096621-38d2284b23ff?w=400&h=400&fit=crop' },
  // Massage Chair
  { name: 'Massage Chair Full', price: 950, desc: 'Full body massage chair with heat therapy.', img: 'https://images.unsplash.com/photo-1540518614846-7eded433c457?w=400&h=400&fit=crop' },
];

const platinumProducts: { name: string; price: number; desc: string; img: string }[] = [
  // Consumer Electronics
  { name: 'MacBook Pro 16"', price: 2499, desc: 'MacBook Pro with M-series chip and 32GB RAM.', img: 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=400&h=400&fit=crop' },
  { name: 'Gaming PC RTX 4080', price: 3000, desc: 'Custom gaming PC with RTX 4080 and 64GB RAM.', img: 'https://images.unsplash.com/photo-1558171813-01a8c8b4590e?w=400&h=400&fit=crop' },
  { name: 'Home Theater 7.2.4', price: 1800, desc: '7.2.4 Dolby Atmos home theater surround system.', img: 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=400&h=400&fit=crop' },
  { name: 'Professional Cinema Drone', price: 2500, desc: 'Cinema-grade drone with 6K camera, 45min flight.', img: 'https://images.unsplash.com/photo-1473968512647-3e447244af8f?w=400&h=400&fit=crop' },
  { name: 'Pro Camera 50mm f/1.2', price: 2200, desc: 'Pro mirrorless camera body with 50mm f/1.2 lens.', img: 'https://images.unsplash.com/photo-1564466809058-bf4114d55352?w=400&h=400&fit=crop' },
  // Bags & Luxury Fashion
  { name: 'Louis Vuitton Neverfull', price: 3000, desc: 'Authentic Louis Vuitton Neverfull handbag.', img: 'https://images.unsplash.com/photo-1590874103328-eac38a683ce7?w=400&h=400&fit=crop' },
  { name: 'Designer Sofa Italian', price: 3200, desc: 'Italian leather 3-seater modern designer sofa.', img: 'https://images.unsplash.com/photo-1526045478516-99145907023c?w=400&h=400&fit=crop' },
  // Jewelry & Watches
  { name: 'Rolex Datejust 41mm', price: 3500, desc: 'Pre-owned Rolex Datejust 41mm automatic watch.', img: 'https://images.unsplash.com/photo-1523170335258-f5ed11844a49?w=400&h=400&fit=crop' },
  { name: 'Diamond Pendant 1ct', price: 2500, desc: '1-carat diamond solitaire pendant necklace.', img: 'https://images.unsplash.com/photo-1515562141589-67f0d569b6c6?w=400&h=400&fit=crop' },
  { name: 'Solid Gold Bracelet', price: 3200, desc: '14K solid gold chain bracelet, 20 grams.', img: 'https://images.unsplash.com/photo-1611591437281-460bfbe1220a?w=400&h=400&fit=crop' },
  { name: 'Sapphire Earrings', price: 2500, desc: 'Natural sapphire and diamond drop earrings.', img: 'https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?w=400&h=400&fit=crop' },
  { name: 'Platinum Ring Diamond', price: 3500, desc: 'Platinum band ring with diamond accent stones.', img: 'https://images.unsplash.com/photo-1605100804763-247f67b3557e?w=400&h=400&fit=crop' },
  // Sports & Cycling
  { name: 'Electric Mountain Bike', price: 2800, desc: 'Full-suspension electric mountain bike 500W.', img: 'https://images.unsplash.com/photo-1571068316344-75bc76f77890?w=400&h=400&fit=crop' },
  { name: 'Carbon Fiber Road Bike', price: 3000, desc: 'Full carbon road bike with Shimano groupset.', img: 'https://images.unsplash.com/photo-1485965120184-e220f721d03e?w=400&h=400&fit=crop' },
  { name: 'Peloton Bike+', price: 2500, desc: 'Peloton Bike+ with rotating screen and weights.', img: 'https://images.unsplash.com/photo-1576678927484-cc907957088c?w=400&h=400&fit=crop' },
  { name: 'Golf Club Set Pro', price: 1800, desc: 'Professional 14-piece golf club set with bag.', img: 'https://images.unsplash.com/photo-1535131749006-b7f58c99034b?w=400&h=400&fit=crop' },
  { name: 'Ski Equipment Full Set', price: 2000, desc: 'Premium skis, boots, bindings, poles bundle.', img: 'https://images.unsplash.com/photo-1551698618-1dfe5d97d256?w=400&h=400&fit=crop' },
  // Smart Home
  { name: 'Smart Home Bundle', price: 1500, desc: 'Complete smart home: lights, locks, cameras, hub.', img: 'https://images.unsplash.com/photo-1558002038-1055907df827?w=400&h=400&fit=crop' },
  // Furniture
  { name: 'Luxury King Mattress', price: 2000, desc: 'Organic latex king mattress with cooling gel.', img: 'https://images.unsplash.com/photo-1631049307264-da0ec9d70304?w=400&h=400&fit=crop' },
  { name: 'Pool Table 8ft Slate', price: 3000, desc: '8-foot slate pool table with full accessories.', img: 'https://images.unsplash.com/photo-1534397860164-120c97f4db0b?w=400&h=400&fit=crop' },
  { name: 'Power Recliner Leather', price: 2000, desc: 'Power recliner with massage and heat function.', img: 'https://images.unsplash.com/photo-1506439773649-6e0eb8cfb237?w=400&h=400&fit=crop' },
  { name: 'Crystal Chandelier', price: 2500, desc: 'Swarovski crystal chandelier with 24 lights.', img: 'https://images.unsplash.com/photo-1543198126-a8ad8e47fb22?w=400&h=400&fit=crop' },
  // Home & Garden
  { name: 'Hot Tub 6-Person', price: 3500, desc: 'Portable hot tub for 6 with jet massage system.', img: 'https://images.unsplash.com/photo-1584738766473-61c083514bf4?w=400&h=400&fit=crop' },
  { name: 'Outdoor Kitchen Island', price: 3500, desc: 'Stainless steel outdoor kitchen with built-in grill.', img: 'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=400&h=400&fit=crop' },
  { name: 'Home Sauna 2-Person', price: 2800, desc: '2-person infrared home sauna cabin.', img: 'https://images.unsplash.com/photo-1540518614846-7eded433c457?w=400&h=400&fit=crop' },
  { name: 'Teak Outdoor Dining Set', price: 3200, desc: 'Teak wood outdoor dining table with 8 chairs.', img: 'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?w=400&h=400&fit=crop' },
  // Musical Instruments
  { name: 'Grand Piano Digital', price: 3500, desc: 'Digital grand piano with 256-note polyphony.', img: 'https://images.unsplash.com/photo-1520523839897-bd0b52f945a0?w=400&h=400&fit=crop' },
  // Home Improvement
  { name: 'Electric Fireplace Built-in', price: 1800, desc: 'Built-in electric fireplace with realistic flames.', img: 'https://images.unsplash.com/photo-1600585152220-90363fe7e115?w=400&h=400&fit=crop' },
  { name: 'Motorized Smart Blinds', price: 2000, desc: 'Whole-home motorized smart blinds package.', img: 'https://images.unsplash.com/photo-1513694203232-719a280e022f?w=400&h=400&fit=crop' },
  // Kitchen
  { name: 'Espresso Bar Commercial', price: 2800, desc: 'Commercial-grade espresso machine with grinder.', img: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=400&h=400&fit=crop' },
  { name: 'Premium Cookware 20pc', price: 1500, desc: '20-piece copper-core premium cookware set.', img: 'https://images.unsplash.com/photo-1585155770913-5f0b3a5a0b1e?w=400&h=400&fit=crop' },
  // Home Gym
  { name: 'Home Gym Complete', price: 3800, desc: 'Full home gym: power rack, bench, weights, cables.', img: 'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=400&h=400&fit=crop' },
  // Smart Mirror
  { name: 'Smart Fitness Mirror', price: 1500, desc: 'Interactive smart mirror with live fitness classes.', img: 'https://images.unsplash.com/photo-1595526114035-0d45ed16cfbf?w=400&h=400&fit=crop' },
  // Luxury Bedding
  { name: 'Egyptian Cotton Bedding', price: 1200, desc: 'Egyptian cotton 1000TC bedding ensemble king.', img: 'https://images.unsplash.com/photo-1616627547584-bf28cee262db?w=400&h=400&fit=crop' },
  // Persian Rug
  { name: 'Persian Silk Rug 8x10', price: 2200, desc: 'Hand-knotted Persian silk rug, 8x10 feet.', img: 'https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?w=400&h=400&fit=crop' },
  // Wine
  { name: 'Wine Collection 12-Bottle', price: 2000, desc: '12-bottle curated premium wine collection.', img: 'https://images.unsplash.com/photo-1510812431401-41d2bd2722f3?w=400&h=400&fit=crop' },
  // Art
  { name: 'Art Print Collection', price: 1200, desc: 'Framed limited-edition art prints, set of 5.', img: 'https://images.unsplash.com/photo-1579783902614-a3fb3927b6a5?w=400&h=400&fit=crop' },
  // Luxury Watch Box
  { name: 'Watch Winder Display', price: 1200, desc: '12-slot luxury watch display case with winder.', img: 'https://images.unsplash.com/photo-1524592094714-0f0654e20314?w=400&h=400&fit=crop' },
  // Arcade
  { name: 'Arcade Cabinet 1000+', price: 3500, desc: 'Full-size arcade cabinet with 1000+ classic games.', img: 'https://images.unsplash.com/photo-1511512578047-dfb367046420?w=400&h=400&fit=crop' },
  // Smart Garden
  { name: 'Smart Indoor Garden', price: 1000, desc: 'Automated indoor garden with LED grow lights.', img: 'https://images.unsplash.com/photo-1416879595882-3373a0480b5b?w=400&h=400&fit=crop' },
  // Pen Collection
  { name: 'Luxury Pen Set', price: 1200, desc: 'Premium pen set with leather display case.', img: 'https://images.unsplash.com/photo-1583485088034-697b5bc54ccd?w=400&h=400&fit=crop' },
  // Telescope
  { name: 'Telescope Computerized', price: 1500, desc: 'Advanced computerized 10-inch reflector telescope.', img: 'https://images.unsplash.com/photo-1532972497782-9816321d2e42?w=400&h=400&fit=crop' },
  // Surfboard
  { name: 'Custom Surfboard', price: 1500, desc: 'Custom-shaped performance surfboard with fins.', img: 'https://images.unsplash.com/photo-1502680390548-bdbac40a3abe?w=400&h=400&fit=crop' },
  // Smoker
  { name: 'Digital Electric Smoker', price: 1000, desc: 'Digital electric smoker with Bluetooth control.', img: 'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=400&h=400&fit=crop' },
  // Home Office
  { name: 'Executive Office Suite', price: 3500, desc: 'Executive desk, chair, and bookshelf set.', img: 'https://images.unsplash.com/photo-1593642632559-0c6d3fc62b89?w=400&h=400&fit=crop' },
  // Vintage
  { name: 'Vinyl Record Collection', price: 1000, desc: '50 rare vinyl records with premium turntable.', img: 'https://images.unsplash.com/photo-1539375665275-f9de415ef9ac?w=400&h=400&fit=crop' },
  // Home Bar
  { name: 'Home Bar Cabinet', price: 2800, desc: 'Complete home bar with cabinet and glassware.', img: 'https://images.unsplash.com/photo-1572116469696-31de0f17cc34?w=400&h=400&fit=crop' },
  // Pearl Necklace
  { name: 'South Sea Pearl Necklace', price: 1800, desc: 'AAA-grade South Sea pearl necklace strand.', img: 'https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?w=400&h=400&fit=crop' },
  // Home Elevator
  { name: 'Residential Elevator', price: 3800, desc: 'Residential 2-floor pneumatic vacuum elevator.', img: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=400&h=400&fit=crop' },
  // Glamping
  { name: 'Glamping Bell Tent', price: 3800, desc: 'Canvas bell tent with furniture for luxury camping.', img: 'https://images.unsplash.com/photo-1504280390367-361c6d9f38f4?w=400&h=400&fit=crop' },
];

const diamondProducts: { name: string; price: number; desc: string; img: string }[] = [
  // Luxury Experiences
  { name: 'Private Jet Charter', price: 7500, desc: 'One-way private jet charter domestic flight.', img: 'https://images.unsplash.com/photo-1540962351504-03099e0a754b?w=400&h=400&fit=crop' },
  { name: 'Luxury Penthouse 3-Night', price: 6000, desc: 'Luxury penthouse suite 3-night stay downtown.', img: 'https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?w=400&h=400&fit=crop' },
  { name: 'Yacht Day Rental', price: 7900, desc: 'Full-day luxury yacht rental with crew and catering.', img: 'https://images.unsplash.com/photo-1567899378494-47b22a2ae96a?w=400&h=400&fit=crop' },
  { name: 'Maldives 7-Night Villa', price: 7500, desc: '7-night overwater villa Maldives all-inclusive.', img: 'https://images.unsplash.com/photo-1514282401047-d79a71a590e8?w=400&h=400&fit=crop' },
  { name: 'African Safari 5-Day', price: 7000, desc: '5-day luxury African safari for two, all-inclusive.', img: 'https://images.unsplash.com/photo-1516426122078-c23e76319801?w=400&h=400&fit=crop' },
  { name: 'Luxury Cruise 10-Night', price: 7000, desc: 'Balcony suite on luxury cruise ship, 10 nights.', img: 'https://images.unsplash.com/photo-1548574505-5e239809ee19?w=400&h=400&fit=crop' },
  { name: 'Helicopter City Tour', price: 4500, desc: 'Private helicopter city tour for 4 people.', img: 'https://images.unsplash.com/photo-1534397860164-120c97f4db0b?w=400&h=400&fit=crop' },
  { name: 'Spa Retreat 7-Day', price: 5500, desc: '7-day luxury spa retreat for two persons.', img: 'https://images.unsplash.com/photo-1544161515-4ab6ce6db874?w=400&h=400&fit=crop' },
  // Luxury Bags & Fashion
  { name: 'Hermes Birkin 30', price: 7000, desc: 'Rare Hermes Birkin 30 handbag, leather.', img: 'https://images.unsplash.com/photo-1563013544-824ae1b704d3?w=400&h=400&fit=crop' },
  { name: 'Chanel Classic Flap', price: 6500, desc: 'Chanel classic flap bag medium caviar leather.', img: 'https://images.unsplash.com/photo-1566150905458-1bf1fc113f0d?w=400&h=400&fit=crop' },
  { name: 'Bespoke Suit Package', price: 5000, desc: '3 bespoke suits from Savile Row tailor.', img: 'https://images.unsplash.com/photo-1594938298603-c8148c4dae35?w=400&h=400&fit=crop' },
  { name: 'Haute Couture Gown', price: 6000, desc: 'Custom haute couture evening gown, designer.', img: 'https://images.unsplash.com/photo-1518622358385-8ea7d0794bf6?w=400&h=400&fit=crop' },
  { name: 'Fur Coat Mink Full', price: 5000, desc: 'Full-length ranch mink fur coat.', img: 'https://images.unsplash.com/photo-1539533113208-f6df8cc8b543?w=400&h=400&fit=crop' },
  { name: 'Luxury Wardrobe Makeover', price: 5500, desc: 'Complete designer wardrobe makeover package.', img: 'https://images.unsplash.com/photo-1558171813-01a8c8b4590e?w=400&h=400&fit=crop' },
  // Jewelry & Watches
  { name: 'Custom Diamond Jewelry', price: 7500, desc: 'Bespoke diamond and gold jewelry set.', img: 'https://images.unsplash.com/photo-1601121141461-9d6647bca1ed?w=400&h=400&fit=crop' },
  { name: 'Patek Philippe Watch', price: 7900, desc: 'Patek Philippe Nautilus steel watch.', img: 'https://images.unsplash.com/photo-1587836374828-4dbafa94cf0e?w=400&h=400&fit=crop' },
  { name: 'Rolex Submariner', price: 7900, desc: 'Rolex Submariner Date stainless steel.', img: 'https://images.unsplash.com/photo-1622434641406-a158123450f9?w=400&h=400&fit=crop' },
  { name: 'Cartier Love Bracelet', price: 5500, desc: 'Genuine Cartier Love bracelet 18K gold.', img: 'https://images.unsplash.com/photo-1611591437281-460bfbe1220a?w=400&h=400&fit=crop' },
  { name: 'Diamond Earrings 2ct', price: 6500, desc: 'VS1 2-carat diamond stud earrings pair.', img: 'https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?w=400&h=400&fit=crop' },
  { name: 'Emerald Ring 3ct', price: 7000, desc: '3-carat Colombian emerald and diamond ring.', img: 'https://images.unsplash.com/photo-1605100804763-247f67b3557e?w=400&h=400&fit=crop' },
  { name: 'Diamond Tennis Bracelet', price: 6500, desc: '5-carat diamond tennis bracelet 18K white gold.', img: 'https://images.unsplash.com/photo-1603561591411-07134e71a2a9?w=400&h=400&fit=crop' },
  { name: 'Ruby Pendant 2ct', price: 5500, desc: '2-carat Burmese ruby pendant with diamonds.', img: 'https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?w=400&h=400&fit=crop' },
  { name: 'Tiffany Diamond Ring', price: 7500, desc: 'Tiffany & Co. 1.5ct diamond engagement ring.', img: 'https://images.unsplash.com/photo-1543294001-f7cd5d7fb516?w=400&h=400&fit=crop' },
  { name: 'Bvlgari Gold Necklace', price: 6000, desc: 'Bvlgari Serpenti Viper gold necklace.', img: 'https://images.unsplash.com/photo-1515562141589-67f0d569b6c6?w=400&h=400&fit=crop' },
  { name: 'Diamond Tiara Custom', price: 7500, desc: 'Custom-made diamond and platinum tiara.', img: 'https://images.unsplash.com/photo-1617038220319-276d3cfab638?w=400&h=400&fit=crop' },
  { name: 'Tanzanite Pendant', price: 5500, desc: 'Rare tanzanite and diamond pendant necklace.', img: 'https://images.unsplash.com/photo-1573408301185-9146fe634ad0?w=400&h=400&fit=crop' },
  { name: 'Antique Gold Pocket Watch', price: 6500, desc: '19th century gold pocket watch, fully restored.', img: 'https://images.unsplash.com/photo-1524592094714-0f0654e20314?w=400&h=400&fit=crop' },
  { name: 'Opal Ring Set', price: 4500, desc: 'Set of 3 Australian black opal rings.', img: 'https://images.unsplash.com/photo-1543294001-f7cd5d7fb516?w=400&h=400&fit=crop' },
  { name: 'Platinum Chronograph', price: 7900, desc: 'Platinum case chronograph with tourbillon.', img: 'https://images.unsplash.com/photo-1523170335258-f5ed11844a49?w=400&h=400&fit=crop' },
  // Automotive
  { name: 'Tesla Reservation', price: 7500, desc: 'Tesla vehicle reservation deposit.', img: 'https://images.unsplash.com/photo-1560958089-b8a1929cea89?w=400&h=400&fit=crop' },
  { name: 'Exotic Car Rental 7-Day', price: 5000, desc: 'Lamborghini rental for 7 days with insurance.', img: 'https://images.unsplash.com/photo-1544636331-e26879cd4d9b?w=400&h=400&fit=crop' },
  { name: 'Race Track Day VIP', price: 4000, desc: 'Full-day supercar track experience with coaching.', img: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=400&h=400&fit=crop' },
  // Home & Renovation
  { name: 'Kitchen Renovation Full', price: 7500, desc: 'Complete kitchen renovation package.', img: 'https://images.unsplash.com/photo-1600585152220-90363fe7e115?w=400&h=400&fit=crop' },
  { name: 'Home Automation Full', price: 7500, desc: 'Complete smart home automation package.', img: 'https://images.unsplash.com/photo-1558002038-1055907df827?w=400&h=400&fit=crop' },
  { name: 'Wine Cellar Custom', price: 6000, desc: 'Custom wine cellar with 200 bottle capacity.', img: 'https://images.unsplash.com/photo-1510812431401-41d2bd2722f3?w=400&h=400&fit=crop' },
  { name: 'Home Cinema Room', price: 7000, desc: '120" screen, 4K projector, Dolby Atmos audio.', img: 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=400&h=400&fit=crop' },
  { name: 'Smart Pool System', price: 7000, desc: 'Automated pool maintenance and heating system.', img: 'https://images.unsplash.com/photo-1572331165267-854da2b10ccc?w=400&h=400&fit=crop' },
  { name: 'Landscape Design Pro', price: 6000, desc: 'Professional landscape design and installation.', img: 'https://images.unsplash.com/photo-1416879595882-3373a0480b5b?w=400&h=400&fit=crop' },
  { name: 'Designer Furniture Set', price: 7000, desc: 'Designer living room: sofa, chairs, table.', img: 'https://images.unsplash.com/photo-1586023492125-27b2c045efd7?w=400&h=400&fit=crop' },
  // Wine & Spirits
  { name: 'Rare Vintage Wine 6-Set', price: 5000, desc: '6-bottle rare vintage wine collection.', img: 'https://images.unsplash.com/photo-1474722883778-792e7990302f?w=400&h=400&fit=crop' },
  { name: 'Whisky Collection 6-Bottle', price: 4500, desc: '6-bottle rare single malt whisky collection.', img: 'https://images.unsplash.com/photo-1527281400683-1aae777175f8?w=400&h=400&fit=crop' },
  { name: 'Luxury Perfume Set 10pc', price: 4000, desc: '10-bottle niche luxury perfume collection.', img: 'https://images.unsplash.com/photo-1541643600914-78b084683601?w=400&h=400&fit=crop' },
  // Art & Collectibles
  { name: 'Original Oil Painting', price: 6000, desc: 'Original oil painting by emerging artist.', img: 'https://images.unsplash.com/photo-1579783902614-a3fb3927b6a5?w=400&h=400&fit=crop' },
  { name: 'Bronze Sculpture Ltd', price: 4500, desc: 'Limited edition bronze sculpture by known artist.', img: 'https://images.unsplash.com/photo-1561839561-b13bcfe4ab0b?w=400&h=400&fit=crop' },
  { name: 'Marble Bust Sculpture', price: 7000, desc: 'Hand-carved Italian marble bust sculpture.', img: 'https://images.unsplash.com/photo-1549887534-1541e9326642?w=400&h=400&fit=crop' },
  // Musical
  { name: 'Baby Grand Piano', price: 7500, desc: 'Baby grand piano Yamaha GB1K.', img: 'https://images.unsplash.com/photo-1520523839897-bd0b52f945a0?w=400&h=400&fit=crop' },
  // Gold Investment
  { name: 'Gold Bar 100g LBMA', price: 6500, desc: '100g 24K gold investment bar LBMA certified.', img: 'https://images.unsplash.com/photo-1610375461246-83df859d849d?w=400&h=400&fit=crop' },
  // Entertainment
  { name: 'VIP Concert Package', price: 5500, desc: 'VIP backstage concert experience for 4.', img: 'https://images.unsplash.com/photo-1459749411175-04bf5292ceea?w=400&h=400&fit=crop' },
  { name: 'Ski Chalet Weekend', price: 6500, desc: 'Private ski chalet 4-night stay with personal chef.', img: 'https://images.unsplash.com/photo-1551698618-1dfe5d97d256?w=400&h=400&fit=crop' },
  { name: 'Coral Reef Dive Trip', price: 4500, desc: 'Private dive expedition to Great Barrier Reef.', img: 'https://images.unsplash.com/photo-1544551763-46a013bb70d5?w=400&h=400&fit=crop' },
  { name: 'Horse Riding 10-Session', price: 4500, desc: '10-session private horse riding lessons.', img: 'https://images.unsplash.com/photo-1553284965-83fd3e82fa5a?w=400&h=400&fit=crop' },
  // Concierge
  { name: 'Annual Concierge Service', price: 7000, desc: 'Annual luxury concierge membership.', img: 'https://images.unsplash.com/photo-1497366216548-37526070297c?w=400&h=400&fit=crop' },
  // Handwoven
  { name: 'Kashmir Silk Rug', price: 5000, desc: 'Handwoven pure silk rug from Kashmir.', img: 'https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?w=400&h=400&fit=crop' },
  // Vintage Car
  { name: 'Vintage Car Restoration', price: 5000, desc: 'Rare vintage car engine restoration component.', img: 'https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?w=400&h=400&fit=crop' },
  // Watch Winder
  { name: 'Watch Winder Cabinet', price: 4000, desc: '12-watch automatic winder display cabinet.', img: 'https://images.unsplash.com/photo-1509048191080-d2984bad6ae5?w=400&h=400&fit=crop' },
];

const trialProducts: { name: string; price: number; desc: string; img: string }[] = [
  { name: 'Mini Phone Stand', price: 5, desc: 'Foldable mini phone stand.', img: 'https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?w=400&h=400&fit=crop' },
  { name: 'Silicone Keychain', price: 6, desc: 'Soft silicone keychain charm.', img: 'https://images.unsplash.com/photo-1591561954555-607968c989ab?w=400&h=400&fit=crop' },
  { name: 'Cotton Tote Bag', price: 7, desc: 'Reusable cotton shopping tote.', img: 'https://images.unsplash.com/photo-1591561954555-607968c989ab?w=400&h=400&fit=crop' },
  { name: 'Sports Wristband', price: 5, desc: 'Sweat-absorbing wristband.', img: 'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?w=400&h=400&fit=crop' },
  { name: 'Plastic Water Bottle', price: 6, desc: '500ml reusable water bottle.', img: 'https://images.unsplash.com/photo-1602143407151-7111542de6e8?w=400&h=400&fit=crop' },
  { name: 'Microfiber Cloth', price: 5, desc: 'Microfiber cleaning cloth pack.', img: 'https://images.unsplash.com/photo-1556909114-f6e7ad7d3136?w=400&h=400&fit=crop' },
  { name: 'Sticky Note Pad', price: 6, desc: 'Pack of 5 sticky note pads.', img: 'https://images.unsplash.com/photo-1531346878377-a5be20888e57?w=400&h=400&fit=crop' },
  { name: 'Gel Pen 5-Pack', price: 7, desc: 'Smooth gel ink pens.', img: 'https://images.unsplash.com/photo-1585336261022-680e295ce3fe?w=400&h=400&fit=crop' },
  { name: 'Hair Tie Set', price: 5, desc: '20-pack elastic hair ties.', img: 'https://images.unsplash.com/photo-1522338242992-e1a54571a9ee?w=400&h=400&fit=crop' },
  { name: 'Phone Lanyard', price: 8, desc: 'Adjustable phone neck lanyard.', img: 'https://images.unsplash.com/photo-1601784551446-20c9e07cdbdb?w=400&h=400&fit=crop' },
  { name: 'Earphone Case', price: 9, desc: 'Silicone earphone case.', img: 'https://images.unsplash.com/photo-1590658268037-6bf12f032f55?w=400&h=400&fit=crop' },
  { name: 'Pocket Mirror', price: 6, desc: 'Compact pocket mirror.', img: 'https://images.unsplash.com/photo-1522338242992-e1a54571a9ee?w=400&h=400&fit=crop' },
  { name: 'Card Holder', price: 9, desc: 'Slim card holder wallet.', img: 'https://images.unsplash.com/photo-1548036328-c9fa89d128fa?w=400&h=400&fit=crop' },
  { name: 'Travel Tag', price: 7, desc: 'Silicone luggage travel tag.', img: 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=400&h=400&fit=crop' },
  { name: 'Mini Notebook', price: 8, desc: 'Pocket-size mini notebook.', img: 'https://images.unsplash.com/photo-1531346878377-a5be20888e57?w=400&h=400&fit=crop' },
  { name: 'Coin Purse', price: 8, desc: 'Zippered fabric coin purse.', img: 'https://images.unsplash.com/photo-1548036328-c9fa89d128fa?w=400&h=400&fit=crop' },
  { name: 'Reusable Straw Set', price: 9, desc: 'Stainless straws with brush.', img: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=400&h=400&fit=crop' },
  { name: 'Cloth Mask 3-Pack', price: 10, desc: 'Washable cotton masks.', img: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=400&h=400&fit=crop' },
  { name: 'Travel Soap Box', price: 7, desc: 'Plastic travel soap container.', img: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=400&h=400&fit=crop' },
  { name: 'Bookmark Set', price: 6, desc: '6-piece magnetic bookmarks.', img: 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=400&h=400&fit=crop' },
  { name: 'Phone Pop Grip', price: 8, desc: 'Stick-on phone pop grip.', img: 'https://images.unsplash.com/photo-1601784551446-20c9e07cdbdb?w=400&h=400&fit=crop' },
  { name: 'Mini Tape Dispenser', price: 7, desc: 'Compact desk tape dispenser.', img: 'https://images.unsplash.com/photo-1531346878377-a5be20888e57?w=400&h=400&fit=crop' },
  { name: 'Earbud Pouch', price: 8, desc: 'Soft earbud carrying pouch.', img: 'https://images.unsplash.com/photo-1590658268037-6bf12f032f55?w=400&h=400&fit=crop' },
  { name: 'Compact Hand Fan', price: 9, desc: 'Foldable hand fan.', img: 'https://images.unsplash.com/photo-1522338242992-e1a54571a9ee?w=400&h=400&fit=crop' },
  { name: 'Travel Pill Box', price: 8, desc: '7-day travel pill organiser.', img: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=400&h=400&fit=crop' },
  { name: 'Phone Screen Wipes', price: 7, desc: '50 pre-moistened screen wipes.', img: 'https://images.unsplash.com/photo-1556909114-f6e7ad7d3136?w=400&h=400&fit=crop' },
  { name: 'Cable Organizer', price: 9, desc: 'Velcro cable management ties.', img: 'https://images.unsplash.com/photo-1583863788434-e58a36330cf0?w=400&h=400&fit=crop' },
  { name: 'Mini Stapler', price: 10, desc: 'Compact desk mini stapler.', img: 'https://images.unsplash.com/photo-1531346878377-a5be20888e57?w=400&h=400&fit=crop' },
  { name: 'Stress Ball', price: 6, desc: 'Squishy stress relief ball.', img: 'https://images.unsplash.com/photo-1559715541-5daf8a0296d0?w=400&h=400&fit=crop' },
  { name: 'Magnetic Hooks 4pk', price: 9, desc: 'Strong magnetic wall hooks.', img: 'https://images.unsplash.com/photo-1416879595882-3373a0480b5b?w=400&h=400&fit=crop' },
  { name: 'Travel Toothbrush Case', price: 7, desc: 'Plastic travel brush case.', img: 'https://images.unsplash.com/photo-1559650656-5d1d361ad10e?w=400&h=400&fit=crop' },
  { name: 'Cup Lid Sleeve', price: 6, desc: 'Reusable silicone cup lid.', img: 'https://images.unsplash.com/photo-1514228742587-6b1558fcca3d?w=400&h=400&fit=crop' },
  { name: 'Mini Carabiner Clip', price: 5, desc: 'Aluminum mini carabiner.', img: 'https://images.unsplash.com/photo-1416879595882-3373a0480b5b?w=400&h=400&fit=crop' },
  { name: 'Door Stopper', price: 7, desc: 'Rubber wedge door stopper.', img: 'https://images.unsplash.com/photo-1416879595882-3373a0480b5b?w=400&h=400&fit=crop' },
  { name: 'Cable Charger 1m', price: 10, desc: '1m USB charging cable.', img: 'https://images.unsplash.com/photo-1583863788434-e58a36330cf0?w=400&h=400&fit=crop' },
  { name: 'Pencil Sharpener', price: 5, desc: 'Twin-hole metal sharpener.', img: 'https://images.unsplash.com/photo-1531346878377-a5be20888e57?w=400&h=400&fit=crop' },
  { name: 'Reusable Sponge 3pk', price: 7, desc: 'Eco kitchen sponge pack.', img: 'https://images.unsplash.com/photo-1556909114-f6e7ad7d3136?w=400&h=400&fit=crop' },
  { name: 'Hair Comb', price: 5, desc: 'Anti-static plastic hair comb.', img: 'https://images.unsplash.com/photo-1522338242992-e1a54571a9ee?w=400&h=400&fit=crop' },
  { name: 'Sun Visor Clip', price: 8, desc: 'Car sun visor cardholder.', img: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?w=400&h=400&fit=crop' },
  { name: 'Travel Bottle 100ml', price: 8, desc: 'Refillable travel bottle.', img: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=400&h=400&fit=crop' },
  { name: 'Sticker Sheet Pack', price: 7, desc: 'Mixed decorative stickers.', img: 'https://images.unsplash.com/photo-1531346878377-a5be20888e57?w=400&h=400&fit=crop' },
  { name: 'Mini Flashlight', price: 9, desc: 'Pocket LED keychain torch.', img: 'https://images.unsplash.com/photo-1416879595882-3373a0480b5b?w=400&h=400&fit=crop' },
  { name: 'Sock 3-Pack', price: 12, desc: 'Cotton ankle sock 3-pack.', img: 'https://images.unsplash.com/photo-1603487742131-4160ec999306?w=400&h=400&fit=crop' },
  { name: 'Bottle Opener', price: 6, desc: 'Stainless bottle opener.', img: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=400&h=400&fit=crop' },
  { name: 'Lint Roller', price: 7, desc: 'Adhesive clothing lint roller.', img: 'https://images.unsplash.com/photo-1556909114-f6e7ad7d3136?w=400&h=400&fit=crop' },
  { name: 'Insulated Cup Sleeve', price: 8, desc: 'Neoprene drink sleeve.', img: 'https://images.unsplash.com/photo-1514228742587-6b1558fcca3d?w=400&h=400&fit=crop' },
  { name: 'Wall Hook 6pk', price: 9, desc: 'Adhesive plastic wall hooks.', img: 'https://images.unsplash.com/photo-1416879595882-3373a0480b5b?w=400&h=400&fit=crop' },
  { name: 'Pen Holder Cup', price: 10, desc: 'Mesh desktop pen holder.', img: 'https://images.unsplash.com/photo-1531346878377-a5be20888e57?w=400&h=400&fit=crop' },
  { name: 'Reusable Coffee Filter', price: 11, desc: 'Stainless reusable filter.', img: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=400&h=400&fit=crop' },
  { name: 'Drawer Liner Roll', price: 12, desc: 'Non-slip drawer liner roll.', img: 'https://images.unsplash.com/photo-1556909114-f6e7ad7d3136?w=400&h=400&fit=crop' },
];

const levelProductSets: Record<MembershipLevel, { name: string; price: number; desc: string; img: string }[]> = {
  trial: trialProducts,
  normal: normalProducts,
  silver: silverProducts,
  gold: goldProducts,
  platinum: platinumProducts,
  diamond: diamondProducts,
};

// Adjective prefixes and suffixes to create unique product name variations
const productPrefixes = [
  '', 'Premium', 'Deluxe', 'Classic', 'Elite', 'Pro', 'Ultra', 'Eco', 'Royal', 'Signature',
  'Artisan', 'Vintage', 'Modern', 'Supreme', 'Grand', 'Compact', 'Luxe', 'Prime', 'Select', 'Essential',
];
const productSuffixes = [
  '', 'Plus', 'Edition', 'Series', 'Collection', 'Special', 'Limited', 'XL', 'Mini', 'Max',
  'V2', 'Pro', 'Lite', 'Gold', 'Platinum', 'Premium', 'Elite', 'Exec', 'Studio', 'Home',
];

// Seeded pseudo-random for deterministic shuffling
function seededRandom(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807 + 0) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function escapeSvgText(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const levelImageThemes: Record<MembershipLevel, { label: string; hueOffset: number }> = {
  trial: { label: 'TRIAL LEVEL', hueOffset: 165 },
  normal: { label: 'NORMAL LEVEL', hueOffset: 12 },
  silver: { label: 'SILVER LEVEL', hueOffset: 210 },
  gold: { label: 'GOLD LEVEL', hueOffset: 42 },
  platinum: { label: 'PLATINUM LEVEL', hueOffset: 282 },
  diamond: { label: 'DIAMOND LEVEL', hueOffset: 168 },
};

function createUniqueProductImage(level: MembershipLevel, name: string, variantKey: string) {
  const seed = Array.from(`${level}-${name}-${variantKey}`).reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const theme = levelImageThemes[level];
  const hueA = (seed + theme.hueOffset) % 360;
  const hueB = (hueA + 36) % 360;
  const hueC = (hueA + 180) % 360;
  const initials = escapeSvgText(
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(word => word[0]?.toUpperCase() ?? '')
      .join('') || 'NP'
  );
  const safeName = escapeSvgText(name);
  const safeVariant = escapeSvgText(variantKey.toUpperCase());
  const safeLevel = escapeSvgText(theme.label);
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" role="img" aria-label="${safeName}">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="hsl(${hueA} 68% 62%)" />
          <stop offset="100%" stop-color="hsl(${hueB} 72% 42%)" />
        </linearGradient>
        <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="hsla(0 0% 100% / 0.28)" />
          <stop offset="100%" stop-color="hsla(0 0% 100% / 0.08)" />
        </linearGradient>
      </defs>
      <rect width="400" height="400" rx="28" fill="url(#bg)" />
      <circle cx="322" cy="78" r="72" fill="hsla(${hueC} 90% 92% / 0.18)" />
      <circle cx="92" cy="320" r="92" fill="hsla(0 0% 100% / 0.12)" />
      <rect x="28" y="28" width="344" height="344" rx="26" fill="url(#glass)" stroke="hsla(0 0% 100% / 0.22)" />
      <text x="40" y="82" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="hsla(0 0% 100% / 0.82)">${safeLevel}</text>
      <text x="40" y="208" font-family="Arial, sans-serif" font-size="96" font-weight="700" fill="white">${initials}</text>
      <text x="40" y="262" font-family="Arial, sans-serif" font-size="26" font-weight="700" fill="white">${safeName}</text>
      <text x="40" y="300" font-family="Arial, sans-serif" font-size="18" fill="hsla(0 0% 100% / 0.82)">${safeVariant}</text>
    </svg>
  `.trim();

  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

const levelPriceRange: Record<MembershipLevel, { min: number; max: number }> = {
  trial: { min: 5, max: 15 },
  normal: { min: 10, max: 49 },
  silver: { min: 150, max: 399 },
  gold: { min: 550, max: 990 },
  platinum: { min: 1050, max: 2050 },
  diamond: { min: 3050, max: 6050 },
};

const levelConfig: Record<MembershipLevel, { count: number; commission: number; dayCount: number }> = {
  trial: { count: 25, commission: 0.5, dayCount: 1 },
  normal: { count: 30, commission: 0.5, dayCount: 5 },
  silver: { count: 35, commission: 0.75, dayCount: 5 },
  gold: { count: 40, commission: 1, dayCount: 5 },
  platinum: { count: 50, commission: 1.5, dayCount: 5 },
  diamond: { count: 55, commission: 2, dayCount: 5 },
};

function clampPrice(price: number, level: MembershipLevel): number {
  const { min, max } = levelPriceRange[level];
  return Math.max(min, Math.min(max, price));
}

function generatePrice(level: MembershipLevel, seed: number): number {
  const { min, max } = levelPriceRange[level];
  const rng = seededRandom(seed);
  rng();
  rng();
  return min + Math.floor(rng() * (max - min + 1));
}

function applyTaskProfitCommission(products: Product[], level: MembershipLevel): Product[] {
  if (level === 'trial' || products.length === 0) return products;

  const taskProducts = products.slice(0, MEMBERSHIP_LIMITS[level]);
  const totalCost = taskProducts.reduce((sum, product) => sum + product.price, 0);
  if (totalCost <= 0) throw new Error(`Cannot calculate task commission for ${level} products with no value.`);

  const { min, max } = TASK_PROFIT_RANGES[level];
  const targetProfit = (min + max) / 2;
  const commission = targetProfit * 100 / totalCost;
  return products.map(product => ({ ...product, commission }));
}

// Curated product photo IDs from Unsplash — real products only, no landscapes
const productPhotoIds: string[] = [
  // Clothing & Fashion
  '1558171813-01a8c8b4590e', '1556905055-8f358a7a47b2', '1591047139829-d91aecb6caea',
  '1525507119028-ed4c629a60a3', '1434389677669-e08b4cac3105', '1489987707025-afc232f7ea0f',
  '1562157873-818bc0726f68', '1603252109303-2751441dd157', '1588850561407-ed78c334e67a',
  '1596755094514-f87e34085b2c', '1551028719-00167b16eac5', '1606107557195-0e29a4b5b4aa',
  '1620799140408-edc6dcb6d633', '1583743814966-8936f5b7be1a', '1594938298603-c8148c4dae35',
  '1578681994506-b8f463449011', '1618354691373-d851c5c3a990', '1576566588028-4147f3842f27',
  '1617952236338-06d2b2959f94', '1552374196-1ab2a1c593e8',
  // Electronics & Gadgets
  '1505740420928-5e560c06d30e', '1523275335684-37898b6baf30', '1526738549149-8e07eca6c147',
  '1546868871-af0de0ae72be', '1585771724684-38269d6639fd', '1588872657578-7efd1f1555ed',
  '1593642632559-0c6d3fc62b89', '1546054454-aa26e2b734c7', '1519389950473-47ba0277781c',
  '1550009158-9ebf69173e03', '1593359677879-a4bb92f829d1', '1601524909162-ae8725290836',
  '1511707171634-5f897ff02aa9', '1587831990711-23ca6441447b', '1592285896910-3e5a9cefe665',
  '1573739653852-4edc2b9c9403', '1589988068337-bfb2f5aca0e4', '1584697964328-b88e0e25f8fb',
  '1555375771-14b2a63968a9', '1600185365926-3a2ce3cdb9eb',
  // Kitchen & Household
  '1556909114-f6e7ad7d3136', '1585386959984-a4155224a1ad', '1585155770913-5f0b3a5a0b1e',
  '1556911220-e15b29be8c8f', '1556909172-54557c7e4fb7', '1585753254425-da2dc10abfe7',
  '1610701596061-2ecf227e85b2', '1600585154340-be6161a56a0c', '1556228720-195a672e8a03',
  '1583337130417-3346a1be7dee', '1595526114035-0d45ed16cfbf', '1567538096621-38d2284b23ff',
  '1570222094114-d054a817e56b', '1556911073-38141963c9e0', '1585585234679-f48614e62c4f',
  '1574269909862-7e1d70bb8078', '1596040033229-a9821ebd058d', '1590794056226-79ef935baafb',
  '1556909212-d5b604d0c90d', '1484154218962-a197022b5858',
  // Toys & Kids
  '1558060370-d644479cb6f7', '1596461404969-9ae70f2830c1', '1513364776144-60967b0f800f',
  '1559650656-5d1d361ad10e', '1611371805429-8b5c1b2c34ba', '1606503153255-59d8b2e4d7a0',
  '1581235720704-06d3acfcb36f', '1596568138035-e61ef19a4e5b', '1587654780540-6a4e0ce76e42',
  '1594736797933-d0501ba2fe65', '1575364289437-fb1479d52732', '1531171074112-89ac56de6e3c',
  '1596870230751-ebdaef1b6e23', '1560343090-f0409e92791a', '1532298229144-0ec0c57515c7',
  '1536154436340-a8a5b504deb4', '1564429238961-141d7c5e2de6', '1587654780256-bfa0dcb3e1e6',
  '1609152856212-10a68e5d7a32', '1515488042361-ee00e0ddd4e4',
  // Food & Beverages
  '1504674900247-0877df9cc836', '1509440159596-0249088772ff', '1549007994-cb92caebd54b',
  '1587049352846-4a222e784d38', '1599599810769-bcde2a09c19b', '1474979266404-7eaacbcd87c5',
  '1555939594-58d7cb561ad1', '1510812431401-41d2bd2722f3', '1556881286-fc6915169721',
  '1495474472287-4d71bcdd2085', '1530549387789-4c1017266635', '1572116469696-31de0f17cc34',
  '1474722883778-792e7990302f', '1509281373149-e957c6296406', '1596591868264-29b2b4e36be4',
  '1527281400683-1aae777175f8', '1602607753832-2a04e93591ea', '1567306226416-28f0efdc88ce',
  '1499636136210-6f4ee915583e', '1504754524776-8f4f37790ca0',
  // Sports & Fitness
  '1517836357463-d25dfeac3438', '1598289431512-b97b0917affc', '1599058917212-d750089bc07e',
  '1601925260368-ae2f83cf8b7f', '1576678927484-cc907957088c', '1534438327276-14e5300c3a48',
  '1503602642458-232111445657', '1535131749006-b7f58c99034b', '1551698618-1dfe5d97d256',
  '1560343776-97e7d202b0ad', '1576871337632-b9aef4c17ab9', '1553062407-98eeb64c6a62',
  '1542291026-7eec264c27ff', '1520219306100-ec4afeeefe58', '1544551763-46a013bb70d5',
  '1547447134-cd3f5c716030', '1502680390548-bdbac40a3abe', '1571068316344-75bc76f77890',
  '1560958089-b8a1929cea89', '1503376780353-7e6692767b70',
  // Bags & Accessories
  '1548036328-c9fa89d128fa', '1584917865442-de89df76afd3', '1590874103328-eac38a683ce7',
  '1563013544-824ae1b704d3', '1566150905458-1bf1fc113f0d', '1572635196237-14b3f281503f',
  '1560769629-975ec94e6a86', '1602751584552-8ba73aad10e1', '1611591437281-460bfbe1220a',
  '1605100804763-247f67b3557e', '1599643478518-a784e5dc4c8f', '1603561591411-07134e71a2a9',
  '1535632066927-ab7c9ab60908', '1543294001-f7cd5d7fb516', '1515562141589-67f0d569b6c6',
  '1583485088034-697b5bc54ccd', '1601121141461-9d6647bca1ed', '1614164185128-e4ec99c436d7',
  '1573408301185-9146fe634ad0', '1617038220319-276d3cfab638',
  // Baby & Kids Clothing
  '1522771739-7c2e131a27f1', '1515488042361-ee00e0ddd4e4', '1519689680058-2a9e1b0eca84',
  '1607453998774-d533f65dac99', '1604467707321-70d009801bf7', '1596870230751-ebdaef1b6e23',
  '1544367567-0f2fcb009e0b', '1612838320302-3b3b3b3b3b3b', '1578439231583-9eca0a7e4db6',
  '1574158622682-e40e69881006', '1602143407151-7111542de6e8', '1559715541-5daf8a0296d0',
  '1587654780540-6a4e0ce76e42', '1608043152269-423dbba4e7e1', '1609091839311-d5365f9ff1c5',
  '1596568138035-e61ef19a4e5b', '1594736797933-d0501ba2fe65', '1575364289437-fb1479d52732',
  '1564429238961-141d7c5e2de6', '1536154436340-a8a5b504deb4',
  // Luxury & Jewelry
  '1523170335258-f5ed11844a49', '1524592094714-0f0654e20314', '1587836374828-4dbafa94cf0e',
  '1622434641406-a158123450f9', '1610375461246-83df859d849d', '1549887534-1541e9326642',
  '1508685096489-7aacd43bd3b1', '1561839561-b13bcfe4ab0b', '1541643600914-78b084683601',
  '1595341888016-a392ef81b7de', '1586075010923-2dd4570fb338', '1539375665275-f9de415ef9ac',
  '1539533113208-f6df8cc8b543', '1543198126-a8ad8e47fb22', '1552422535-c45813c61732',
  '1509048191080-d2984bad6ae5', '1459749411175-04bf5292ceea', '1553284965-83fd3e82fa5a',
  '1550009158-9ebf69173e03', '1542393545-10f5cde2c810',
  // Home & Furniture
  '1555041469-a586c61ea9bc', '1526045478516-99145907023c', '1540518614846-7eded433c457',
  '1631049307264-da0ec9d70304', '1600585152220-90363fe7e115', '1616627547584-bf28cee262db',
  '1560448204-e02f11c3d0e2', '1600210492486-724fe5c67fb0', '1506439773649-6e0eb8cfb237',
  '1513694203232-719a280e022f', '1416879595882-3373a0480b5b', '1586023492125-27b2c045efd7',
  '1600210491892-03d54c0aaf87', '1600210491369-e753d0a84a1e', '1560343090-f0409e92791a',
  '1626806787461-102c1bfaaea1', '1600585154340-be6161a56a0c', '1483058712412-4245e9b90334',
  '1556909114-f6e7ad7d3136', '1585585234679-f48614e62c4f',
  // Books & Stationery
  '1544716278-ca5e3f4abd8c', '1513364776144-60967b0f800f', '1507473885765-e6ed057ab6fe',
  '1531297484001-80022131f5a1', '1486406146926-c627a92ad1ab', '1497366216548-37526070297c',
  '1498050108023-c5249f4df085', '1517694712202-14dd9538aa97', '1586075010923-2dd4570fb338',
  '1544544048-2cb37c4a9fa1', '1512820790803-83ca734da794', '1516979187457-637abb4f9353',
  '1515125520141-3e3b67bc0a88', '1519682577862-22b62b24e493', '1529473814998-077b4fec6770',
  '1543002588-bfa74002ed7e', '1476275466078-f5ba147c5f26', '1519802093-a887e30d5ced',
  '1491841573634-28140fc7ced7', '1456324504439-367cee3b3c32',
];

// Get a unique product photo by index — cycles through curated product photos
function uniqueProductPhoto(seed: string): string {
  // Hash seed to get a deterministic index
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = ((hash << 5) - hash) + seed.charCodeAt(i);
    hash |= 0;
  }
  const idx = Math.abs(hash) % productPhotoIds.length;
  return `https://images.unsplash.com/photo-${productPhotoIds[idx]}?w=400&h=400&fit=crop`;
}

function getBundledPhotoProducts(seed: number) {
  return getShuffledBundledWarehouseProductPhotos(seed).map(photo => {
    const product = levelProductSets[photo.level].find(item => item.name === photo.name);
    if (!product) throw new Error(`Missing product details for bundled photo "${photo.name}".`);
    return { ...product, img: photo.image };
  });
}

const tierPhotoDeck = getBundledPhotoProducts(2026121701);
if (tierPhotoDeck.length < platinumProducts.length + diamondProducts.length) {
  throw new Error('Insufficient bundled product photos for Platinum and Diamond warehouses.');
}
const tierPhotoAssignments = {
  platinum: tierPhotoDeck.slice(0, platinumProducts.length),
  diamond: tierPhotoDeck.slice(platinumProducts.length, platinumProducts.length + diamondProducts.length),
};

// Generate a large unique pool for a level — enough for all 20 groups
function generateExpandedPool(level: MembershipLevel): { name: string; price: number; desc: string; img: string }[] {
  const base = levelProductSets[level];
  const tierPhotos = level === 'platinum' || level === 'diamond' ? tierPhotoAssignments[level] : null;
  if (tierPhotos && tierPhotos.length !== base.length) {
    throw new Error(`Bundled photo count does not match the ${level} product catalog.`);
  }
  const baseProducts = base.map((item, index) => {
    const tierPhoto = tierPhotos?.[index];
    if (tierPhoto) {
      return { ...item, name: tierPhoto.name, desc: tierPhoto.desc, img: tierPhoto.img };
    }
    const image = getWarehouseProductPhoto(level, item.name)
      ?? (item.img.startsWith('https://') ? item.img : uniqueProductPhoto(`${level}-base-${index}`));
    return { ...item, img: image };
  });
  const { count, dayCount } = levelConfig[level];
  const totalNeeded = count * dayCount * 2 * 2; // dayCount × 2 groups × 2 to keep room for safe variants
  const pool: { name: string; price: number; desc: string; img: string }[] = [];
  const usedNames = new Set<string>();

  for (const [index, item] of baseProducts.entries()) {
    const price = level === 'trial' ? clampPrice(item.price, level) : generatePrice(level, index + 1);
    pool.push({ ...item, price });
    usedNames.add(item.name);
  }

  let variantRound = 0;
  while (pool.length < totalNeeded) {
    variantRound++;
    for (const item of baseProducts) {
      if (pool.length >= totalNeeded) break;
      const prefix = productPrefixes[variantRound % productPrefixes.length];
      const suffix = productSuffixes[Math.floor(variantRound / productPrefixes.length) % productSuffixes.length];
      let variantName = item.name;
      if (prefix && suffix) variantName = `${prefix} ${item.name} ${suffix}`;
      else if (prefix) variantName = `${prefix} ${item.name}`;
      else if (suffix) variantName = `${item.name} ${suffix}`;
      else variantName = `${item.name} Var${variantRound}`;

      if (usedNames.has(variantName)) {
        variantName = `${variantName} #${variantRound}`;
      }
      if (usedNames.has(variantName)) continue;
      usedNames.add(variantName);

      const variantImg = getWarehouseProductPhoto(level, item.name)
        ?? (item.img.startsWith('/warehouse-products/')
          ? item.img
          : uniqueProductPhoto(`${level}-v${variantRound}-${pool.length}`));

      const rng = seededRandom(variantRound * 1000 + pool.length);
      const priceFactor = 0.85 + rng() * 0.30;
      const variantPrice = level === 'trial'
        ? clampPrice(Math.round(item.price * priceFactor), level)
        : generatePrice(level, variantRound * 1000 + pool.length);

      pool.push({
        name: variantName,
        price: variantPrice,
        desc: item.desc,
        img: variantImg,
      });
    }
  }

  return pool;
}

const expandedPoolCache: Partial<Record<MembershipLevel, { name: string; price: number; desc: string; img: string }[]>> = {};

function getExpandedPool(level: MembershipLevel) {
  if (!expandedPoolCache[level]) {
    expandedPoolCache[level] = generateExpandedPool(level);
  }

  return expandedPoolCache[level]!;
}

const generateProducts = (offset: number, count: number, commission: number, level: MembershipLevel, startIdx: number = 0, day?: number, group?: string): Product[] => {
  const pool = getExpandedPool(level);
  if (startIdx + count > pool.length) {
    throw new Error(`Insufficient unique products for ${level} warehouse generation.`);
  }
  const products: Product[] = [];
  for (let i = 0; i < count; i++) {
    const item = pool[startIdx + i];
    products.push({
      id: `prod-${level}-d${day || 0}-${group || 'x'}-${offset}-${i}`,
      name: item.name,
      image: item.img,
      price: item.price,
      description: item.desc,
      commission,
      assigned: 0,
      total: 0,
    });
  }
  return products;
};

const WAREHOUSE_STORAGE_KEY = 'dm_product_warehouse';

function hasDuplicateProductsAcrossGroups(levelData: Record<number, DayData>) {
  const seenNames = new Set<string>();
  const seenImages = new Set<string>();

  const dayKeys = Object.keys(levelData).map(n => Number(n)).sort((a, b) => a - b);
  for (const day of dayKeys) {
    for (const group of ['a', 'b'] as const) {
      for (const product of levelData[day]?.[group] ?? []) {
        const normalizedName = product.name.trim().toLowerCase();
        const normalizedImage = product.image.trim();
        if (seenNames.has(normalizedName) || seenImages.has(normalizedImage)) {
          return true;
        }
        seenNames.add(normalizedName);
        seenImages.add(normalizedImage);
      }
    }
  }

  return false;
}

function getLevelDuplicateError(levelData: Record<number, DayData>, candidate: { id?: string; name: string; image: string }) {
  const normalizedName = candidate.name.trim().toLowerCase();
  const normalizedImage = candidate.image.trim();

  const dayKeys = Object.keys(levelData).map(n => Number(n)).sort((a, b) => a - b);
  for (const day of dayKeys) {
    for (const group of ['a', 'b'] as const) {
      for (const product of levelData[day]?.[group] ?? []) {
        if (candidate.id && product.id === candidate.id) continue;
        if (normalizedName && product.name.trim().toLowerCase() === normalizedName) {
          return 'A product with this name already exists in another group for this level.';
        }
        if (normalizedImage && product.image.trim() === normalizedImage) {
          return 'A product with this image already exists in another group for this level.';
        }
      }
    }
  }

  return null;
}

// Shuffle array in-place using seeded random
function seededShuffle<T>(arr: T[], seed: number): T[] {
  const rng = seededRandom(seed);
  const result = [...arr];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function buildWarehouseLevel(level: MembershipLevel): Record<number, DayData> {
  const { count, commission, dayCount } = levelConfig[level];
  const days: Record<number, DayData> = {};

  for (let d = 1; d <= dayCount; d++) {
    const groupIndex = (d - 1) * 2;
    const startA = groupIndex * count;
    const startB = (groupIndex + 1) * count;

    // Generate products then shuffle for random category placement
    const productsA = generateProducts(d * 1000 + levels.indexOf(level) * 100, count, commission, level, startA, d, 'a');
    const productsB = generateProducts(d * 1000 + levels.indexOf(level) * 100 + 50, count, commission, level, startB, d, 'b');

    days[d] = {
      a: applyTaskProfitCommission(seededShuffle(productsA, d * 137 + levels.indexOf(level) * 31), level),
      b: applyTaskProfitCommission(seededShuffle(productsB, d * 251 + levels.indexOf(level) * 47), level),
    };
  }

  return days;
}


// Exported so user-side can generate warehouse without localStorage
export function generateWarehouseForLevel(level: MembershipLevel): Record<number, DayData> {
  return buildWarehouseLevel(level);
}

// --- DB Persistence for warehouse edits ---
interface WarehouseEdit {
  id: string;
  level: string;
  day: number;
  grp: string;
  name: string;
  image: string;
  price: number;
  description: string;
  commission: number;
  is_deleted: boolean;
  is_added: boolean;
}

let _editsCache: WarehouseEdit[] | null = null;
let _editsByLevelCache: Partial<Record<MembershipLevel, WarehouseEdit[]>> = {};
let _editsPromise: Promise<WarehouseEdit[]> | null = null;
let _editsByLevelPromise: Partial<Record<MembershipLevel, Promise<WarehouseEdit[]>>> = {};
let _editsCacheAt = 0;
let _editsByLevelCacheAt: Partial<Record<MembershipLevel, number>> = {};
const EDITS_TTL_MS = 60_000;

const WAREHOUSE_EDIT_COLUMNS = 'id,level,day,grp,name,image,price,description,commission,is_deleted,is_added';

async function loadWarehouseEdits(force = false, level?: MembershipLevel): Promise<WarehouseEdit[]> {
  if (level) {
    const levelFresh = _editsByLevelCache[level] && Date.now() - (_editsByLevelCacheAt[level] || 0) < EDITS_TTL_MS;
    if (!force && levelFresh) return _editsByLevelCache[level] || [];
    if (!force && _editsByLevelPromise[level]) return _editsByLevelPromise[level] as Promise<WarehouseEdit[]>;
    _editsByLevelPromise[level] = (async () => {
      const { data, error } = await supabase
        .from('warehouse_edits')
        .select(WAREHOUSE_EDIT_COLUMNS)
        .eq('level', level)
        .limit(1000);
      if (error) {
        console.error('Failed to load warehouse edits:', error);
        _editsByLevelPromise[level] = undefined;
        return _editsByLevelCache[level] || [];
      }
      const result = (data || []).map((r: any) => ({ ...r, day: Number(r.day) })) as WarehouseEdit[];
      _editsByLevelCache[level] = result;
      _editsByLevelCacheAt[level] = Date.now();
      _editsByLevelPromise[level] = undefined;
      return result;
    })();
    return _editsByLevelPromise[level] as Promise<WarehouseEdit[]>;
  }

  const fresh = _editsCache && Date.now() - _editsCacheAt < EDITS_TTL_MS;
  if (!force && fresh) return _editsCache!;
  if (!force && _editsPromise) return _editsPromise;
  _editsPromise = (async () => {
    const { data, error } = await supabase.from('warehouse_edits').select(WAREHOUSE_EDIT_COLUMNS).limit(2000);
    if (error) { console.error('Failed to load warehouse edits:', error); _editsPromise = null; return _editsCache || []; }
    const result = (data || []).map((r: any) => ({ ...r, day: Number(r.day) })) as WarehouseEdit[];
    _editsCache = result;
    _editsCacheAt = Date.now();
    _editsByLevelCache = levels.reduce((acc, lvl) => {
      acc[lvl] = result.filter(e => e.level === lvl);
      _editsByLevelCacheAt[lvl] = Date.now();
      return acc;
    }, {} as Partial<Record<MembershipLevel, WarehouseEdit[]>>);
    _editsPromise = null;
    return result;
  })();
  return _editsPromise;
}

export function invalidateWarehouseEditsCache() {
  _editsCache = null;
  _editsByLevelCache = {};
  _editsCacheAt = 0;
  _editsByLevelCacheAt = {};
  _editsPromise = null;
  _editsByLevelPromise = {};
}

async function saveWarehouseEdits(edits: WarehouseEdit[]): Promise<boolean> {
  const rows = edits.map(edit => ({
      id: edit.id,
      level: edit.level,
      day: String(edit.day),
      grp: edit.grp,
      name: edit.name,
      image: edit.image,
      price: edit.price,
      description: edit.description,
      commission: edit.commission,
      is_deleted: edit.is_deleted,
      is_added: edit.is_added,
      updated_at: new Date().toISOString(),
    }));
  const { error } = await (supabase.from('warehouse_edits') as any).upsert(rows, { onConflict: 'id' });
  if (error) {
    console.error('Failed to save warehouse edits:', error);
    return false;
  }

  // Keep in-memory edits cache in sync so user-side reads see the change instantly
  for (const edit of edits) {
    if (_editsCache) {
      const idx = _editsCache.findIndex(e => e.id === edit.id);
      if (idx >= 0) _editsCache[idx] = edit;
      else _editsCache.push(edit);
      _editsCacheAt = Date.now();
    }
    const level = edit.level as MembershipLevel;
    if (_editsByLevelCache[level]) {
      const idx = _editsByLevelCache[level].findIndex(e => e.id === edit.id);
      if (idx >= 0) _editsByLevelCache[level][idx] = edit;
      else _editsByLevelCache[level].push(edit);
      _editsByLevelCacheAt[level] = Date.now();
    }
  }
  return true;
}

async function saveWarehouseEdit(edit: WarehouseEdit): Promise<boolean> {
  return saveWarehouseEdits([edit]);
}

async function deleteWarehouseEdit(id: string): Promise<boolean> {
  const { error } = await supabase
    .from('warehouse_edits')
    .delete()
    .eq('id', id);
  if (error) {
    console.error('Failed to delete warehouse edit:', error);
    return false;
  }
  if (_editsCache) {
    _editsCache = _editsCache.filter(e => e.id !== id);
    _editsCacheAt = Date.now();
  }
  for (const level of levels) {
    if (_editsByLevelCache[level]) {
      _editsByLevelCache[level] = _editsByLevelCache[level].filter(e => e.id !== id);
      _editsByLevelCacheAt[level] = Date.now();
    }
    return true;
  }
}

function applyEditsToWarehouse(base: WarehouseData, edits: WarehouseEdit[]): WarehouseData {
  const result: WarehouseData = JSON.parse(JSON.stringify(base));
  for (const edit of edits) {
    const level = edit.level as MembershipLevel;
    if (!result[level] || !result[level][edit.day]) continue;
    const grp = edit.grp as 'a' | 'b';
    if (!result[level][edit.day][grp]) continue;

    if (edit.is_added) {
      // Add product if not already there
      const exists = result[level][edit.day][grp].some(p => p.id === edit.id);
      if (!exists) {
        result[level][edit.day][grp].push({
          id: edit.id,
          name: edit.name,
          image: edit.image,
          price: edit.price,
          description: edit.description,
          commission: edit.commission,
          assigned: 0,
          total: 0,
        });
      }
    } else if (edit.is_deleted) {
      result[level][edit.day][grp] = result[level][edit.day][grp].filter(p => p.id !== edit.id);
    } else {
      // Update existing product
      result[level][edit.day][grp] = result[level][edit.day][grp].map(p =>
        p.id === edit.id
          ? { ...p, name: edit.name, image: edit.image, price: edit.price, description: edit.description, commission: edit.commission }
          : p
      );
    }
  }
  return result;
}

// Exported for user-side task submission to also apply edits
export async function generateWarehouseForLevelWithEdits(level: MembershipLevel): Promise<Record<number, DayData>> {
  const base = buildWarehouseLevel(level);
  const levelEdits = await loadWarehouseEdits(false, level);
  if (levelEdits.length === 0) return base;
  const fullBase: WarehouseData = { trial: {} as any, normal: {} as any, silver: {} as any, gold: {} as any, platinum: {} as any, diamond: {} as any };
  fullBase[level] = base;
  const applied = applyEditsToWarehouse(fullBase, levelEdits);
  for (const day of Object.values(applied[level])) {
    day.a = applyTaskProfitCommission(day.a, level);
    day.b = applyTaskProfitCommission(day.b, level);
  }
  return applied[level];
}

const WAREHOUSE_VERSION_ISOLATED = 'v18-db-persistent-edits';

// In-memory warehouse cache (no localStorage — too large)
let _warehouseCache: WarehouseData | null = null;

const createWarehouse = (): WarehouseData => {
  // If cache exists but is missing any level (e.g. after adding 'trial'),
  // rebuild missing levels so admin can always open every tab/day/group.
  if (_warehouseCache) {
    let mutated = false;
    for (const level of levels) {
      if (!_warehouseCache[level] || Object.keys(_warehouseCache[level]).length === 0) {
        _warehouseCache[level] = buildWarehouseLevel(level);
        mutated = true;
      } else {
        const { dayCount } = levelConfig[level];
        for (let d = 1; d <= dayCount; d++) {
          if (!_warehouseCache[level][d]) {
            const rebuilt = buildWarehouseLevel(level);
            _warehouseCache[level] = rebuilt;
            mutated = true;
            break;
          }
        }
      }
    }
    if (mutated) _warehouseCache = { ..._warehouseCache };
    return _warehouseCache;
  }
  const data: Partial<WarehouseData> = {};
  for (const level of levels) {
    data[level] = buildWarehouseLevel(level);
  }
  _warehouseCache = data as WarehouseData;
  return _warehouseCache;
};

const defaultPremiumProductsBase: Record<MembershipLevel, PremiumProduct[]> = {
  trial: [],
  normal: [
    { id: 'pn1', name: 'Deluxe Tea Sampler', image: '', price: 35, commission: 5, description: 'Premium tea collection with 20 varieties', name2: 'Bamboo Kitchen Set', image2: '', price2: 42 },
    { id: 'pn2', name: 'Aromatherapy Diffuser', image: '', price: 38, commission: 5, description: 'Ultrasonic diffuser with 6 essential oils', name2: 'Leather Journal', image2: '', price2: 28 },
    { id: 'pn3', name: 'Gourmet Coffee Beans', image: '', price: 45, commission: 5, description: 'Single-origin specialty coffee beans, 1kg', name2: 'Ceramic Coffee Mug', image2: '', price2: 16 },
    { id: 'pn4', name: 'Scented Candle Set', image: '', price: 40, commission: 5, description: 'Set of 3 soy wax candles', name2: 'Mixed Nuts Pack', image2: '', price2: 22 },
    { id: 'pn5', name: 'Yoga Mat Premium', image: '', price: 48, commission: 5, description: 'Non-slip eco-friendly TPE yoga mat', name2: 'Foam Roller', image2: '', price2: 25 },
  ],
  silver: [
    { id: 'ps1', name: 'Luxury Perfume Set', image: '', price: 180, commission: 8, description: 'Premium fragrance collection, 3 bottles', name2: 'Silk Scarf', image2: '', price2: 55 },
    { id: 'ps2', name: 'Premium Headphones', image: '', price: 250, commission: 8, description: 'Studio-quality wireless headphones', name2: 'Webcam HD 1080p', image2: '', price2: 58 },
    { id: 'ps3', name: 'Smart Home Speaker', image: '', price: 199, commission: 8, description: 'Voice-controlled smart speaker with display', name2: 'Fitness Tracker Watch', image2: '', price2: 280 },
    { id: 'ps4', name: 'Leather Weekend Bag', image: '', price: 320, commission: 8, description: 'Full-grain leather weekend travel bag', name2: 'Sunglasses UV400', image2: '', price2: 65 },
    { id: 'ps5', name: 'Remote Control Car', image: '', price: 55, commission: 8, description: 'High-speed RC off-road vehicle', name2: 'Sleeping Bag', image2: '', price2: 55 },
  ],
  gold: [
    { id: 'pg1', name: 'Swiss Automatic Watch', image: '', price: 800, commission: 10, description: 'Swiss movement automatic watch', name2: 'Designer Briefcase', image2: '', price2: 650 },
    { id: 'pg2', name: 'Drone 4K Pro', image: '', price: 750, commission: 10, description: '4K drone with gimbal and 40min flight', name2: 'Electric Longboard', image2: '', price2: 850 },
    { id: 'pg3', name: 'Home Espresso Station', image: '', price: 900, commission: 10, description: 'Professional espresso machine with grinder', name2: 'Smart Home Speaker', image2: '', price2: 199 },
    { id: 'pg4', name: 'Electric Scooter', image: '', price: 700, commission: 10, description: 'Foldable electric scooter 30km range', name2: 'Drone 4K Pro', image2: '', price2: 750 },
    { id: 'pg5', name: 'Gaming Console', image: '', price: 999, commission: 10, description: 'Latest generation gaming console bundle', name2: 'Premium Headphones', image2: '', price2: 250 },
  ],
  platinum: [
    { id: 'pp1', name: 'Cartier Bracelet', image: '', price: 3500, commission: 12, description: 'Genuine Cartier Love bracelet', name2: 'Diamond Earrings', image2: '', price2: 3200 },
    { id: 'pp2', name: 'Home Cinema Projector', image: '', price: 2800, commission: 12, description: 'Laser projector with 150-inch screen', name2: 'Luxury Spa Package', image2: '', price2: 3000 },
    { id: 'pp3', name: 'Antique Grandfather Clock', image: '', price: 3800, commission: 12, description: 'Restored Victorian grandfather clock', name2: 'Swiss Automatic Watch', image2: '', price2: 800 },
    { id: 'pp4', name: 'Luxury Wine Collection', image: '', price: 2500, commission: 12, description: 'Curated fine wine collection 12 bottles', name2: 'Home Espresso Station', image2: '', price2: 900 },
    { id: 'pp5', name: 'Designer Handbag', image: '', price: 3999, commission: 12, description: 'Limited edition designer handbag', name2: 'Luxury Perfume Set', image2: '', price2: 180 },
  ],
  diamond: [
    { id: 'pd1', name: 'Private Yacht Cruise', image: '', price: 7500, commission: 15, description: '3-day private yacht cruise experience', name2: 'Bvlgari Diamond Set', image2: '', price2: 7000 },
    { id: 'pd2', name: 'Luxury Villa Weekend', image: '', price: 6500, commission: 15, description: 'Private luxury villa 4-night stay', name2: 'Helicopter Island Tour', image2: '', price2: 5500 },
    { id: 'pd3', name: 'Platinum Investment Bar', image: '', price: 7999, commission: 15, description: '100g platinum investment bar certified', name2: 'Cartier Bracelet', image2: '', price2: 3500 },
    { id: 'pd4', name: 'Supercar Experience', image: '', price: 5000, commission: 15, description: '3-day supercar rental experience', name2: 'Private Yacht Cruise', image2: '', price2: 7500 },
    { id: 'pd5', name: 'Royal Diamond Necklace', image: '', price: 7800, commission: 15, description: '2ct diamond necklace in platinum', name2: 'Luxury Villa Weekend', image2: '', price2: 6500 },
  ],
};

const premiumPhotoDeck = getBundledPhotoProducts(2026121702);
let premiumPhotoIndex = 0;
const defaultPremiumProducts = levels.reduce((products, level) => {
  products[level] = (defaultPremiumProductsBase[level] ?? []).map(item => {
    const first = premiumPhotoDeck[premiumPhotoIndex++];
    const second = premiumPhotoDeck[premiumPhotoIndex++];
    if (!first || !second) throw new Error('Insufficient bundled photos for premium product combos.');
    return {
      ...item,
      name: first.name,
      image: first.img,
      description: first.desc,
      name2: second.name,
      image2: second.img,
    };
  });
  return products;
}, {} as Record<MembershipLevel, PremiumProduct[]>);

const PREMIUM_STORAGE_KEY = 'dm_premium_warehouse';
const PREMIUM_SETTING_KEY = 'premium_warehouse';

function getPremiumWarehouse(): PremiumWarehouseData {
  try {
    const data = localStorage.getItem(PREMIUM_STORAGE_KEY);
    const parsed = data ? JSON.parse(data) : {};
    return normalizePremiumWarehouse(parsed);
  } catch { return defaultPremiumProducts; }
}

function normalizePremiumWarehouse(value: Partial<PremiumWarehouseData> | null | undefined): PremiumWarehouseData {
  const merged: PremiumWarehouseData = { ...defaultPremiumProducts };
  for (const level of levels) {
    const items = Array.isArray(value?.[level]) ? value[level]! : (defaultPremiumProducts[level] ?? []);
    merged[level] = items.map(item => {
      const defaults = defaultPremiumProducts[level].find(product => product.id === item.id);
      if (!defaults) return item;

      const useDefaultImage = !item.image?.trim();
      const useDefaultImage2 = !item.image2?.trim();
      return {
        ...item,
        ...(useDefaultImage
          ? { name: defaults.name, image: defaults.image, description: defaults.description }
          : {}),
        ...(useDefaultImage2 ? { name2: defaults.name2, image2: defaults.image2 } : {}),
      };
    });
  }
  return merged;
}

async function savePremiumWarehouse(data: PremiumWarehouseData): Promise<void> {
  await savePlatformSetting(PREMIUM_SETTING_KEY, data);
  try {
    localStorage.setItem(PREMIUM_STORAGE_KEY, JSON.stringify(data));
  } catch (error) {
    console.error('Unable to cache premium warehouse settings:', error);
  }
}

export function getPremiumProductsForLevel(level: MembershipLevel): PremiumProduct[] {
  return getPremiumWarehouse()[level] || [];
}

export async function fetchPremiumWarehouseFromCloud(): Promise<PremiumWarehouseData> {
  const value = await fetchPlatformSetting<Partial<PremiumWarehouseData>>(PREMIUM_SETTING_KEY, getPremiumWarehouse());
  const normalized = normalizePremiumWarehouse(value);
  try {
    localStorage.setItem(PREMIUM_STORAGE_KEY, JSON.stringify(normalized));
  } catch (error) {
    console.error('Unable to cache premium warehouse settings:', error);
  }
  return normalized;
}

export function subscribePremiumWarehouse(cb: (data: PremiumWarehouseData) => void): () => void {
  return subscribePlatformSetting<Partial<PremiumWarehouseData>>(PREMIUM_SETTING_KEY, value => {
    if (!value) return;
    const normalized = normalizePremiumWarehouse(value);
    try {
      localStorage.setItem(PREMIUM_STORAGE_KEY, JSON.stringify(normalized));
    } catch (error) {
      console.error('Unable to cache premium warehouse settings:', error);
    }
    cb(normalized);
  });
}

export default function ProductWarehouse() {
  const { user } = useAuth();
  const isSuper = hasSuperAdminAccess(user?.email, user?.role);
  const [warehouse, setWarehouseState] = useState<WarehouseData>(createWarehouse);
  // Wrapper that updates in-memory cache on every change
  const setWarehouse = (updater: WarehouseData | ((prev: WarehouseData) => WarehouseData)) => {
    setWarehouseState(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      _warehouseCache = next;
      return next;
    });
  };
  const [activeLevel, setActiveLevel] = useState<MembershipLevel>('normal');
  const [openDay, setOpenDay] = useState<number | null>(null);
  const [openGroup, setOpenGroup] = useState<'a' | 'b' | null>(null);
  const [editProduct, setEditProduct] = useState<Product | null>(null);
  const [editForm, setEditForm] = useState({ name: '', image: '', price: '', description: '', commission: '' });
  const [addDialog, setAddDialog] = useState(false);
  const [newProduct, setNewProduct] = useState({ name: '', image: '', price: '', description: '', commission: '0.5' });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const editFileRef = useRef<HTMLInputElement>(null);

  // Premium products state
  const [premiumProducts, setPremiumProducts] = useState<PremiumWarehouseData>(getPremiumWarehouse);
  useEffect(() => {
    let active = true;
    fetchPremiumWarehouseFromCloud()
      .then(value => { if (active) setPremiumProducts(value); })
      .catch(error => {
        console.error('Unable to load premium warehouse settings:', error);
        toast.error('Failed to load premium warehouse settings');
      });
    const unsubscribe = subscribePremiumWarehouse(value => {
      if (active) setPremiumProducts(value);
    });
    return () => { active = false; unsubscribe(); };
  }, []);
  // Premium combo bulk-upload state: tap image slots in order, then upload N files
  const [premiumBulkMode, setPremiumBulkMode] = useState(false);
  const [premiumBulkSelection, setPremiumBulkSelection] = useState<{ id: string; slot: 'image' | 'image2' }[]>([]);
  const premiumBulkFileRef = useRef<HTMLInputElement>(null);
  const togglePremiumBulkSelect = (id: string, slot: 'image' | 'image2') => {
    setPremiumBulkSelection(prev => {
      const idx = prev.findIndex(s => s.id === id && s.slot === slot);
      return idx >= 0 ? prev.filter((_, i) => i !== idx) : [...prev, { id, slot }];
    });
  };
  const exitPremiumBulkMode = () => { setPremiumBulkMode(false); setPremiumBulkSelection([]); };
  const [editPremium, setEditPremium] = useState<PremiumProduct | null>(null);
  const [editPremiumForm, setEditPremiumForm] = useState({ name: '', image: '', price: '', commission: '', description: '', name2: '', image2: '', price2: '' });
  const [addPremiumOpen, setAddPremiumOpen] = useState(false);
  const [newPremium, setNewPremium] = useState({ name: '', image: '', price: '', commission: '', description: '', name2: '', image2: '', price2: '' });
  const premiumFileRef = useRef<HTMLInputElement>(null);
  const premiumFile2Ref = useRef<HTMLInputElement>(null);
  const editPremiumFileRef = useRef<HTMLInputElement>(null);
  const editPremiumFile2Ref = useRef<HTMLInputElement>(null);

  // For add/edit context
  const [addDay, setAddDay] = useState(1);
  const [addGroup, setAddGroup] = useState<'a' | 'b'>('a');
  const [editsLoaded, setEditsLoaded] = useState(false);
  // Bulk image upload state (per open group session)
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkSelection, setBulkSelection] = useState<string[]>([]);
  const bulkFileRef = useRef<HTMLInputElement>(null);

  // Load saved edits from DB on mount
  useEffect(() => {
    loadWarehouseEdits().then(edits => {
      if (edits.length > 0) {
        setWarehouseState(prev => {
          const applied = applyEditsToWarehouse(prev, edits);
          _warehouseCache = applied;
          return applied;
        });
      }
      setEditsLoaded(true);
    });
    // Realtime: when any admin edits a product, refresh so changes propagate
    // across sessions and never appear to "restore to default".
    const channel = supabase
      .channel('warehouse_edits_admin')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'warehouse_edits' }, async () => {
        invalidateWarehouseEditsCache();
        const fresh = await loadWarehouseEdits(true);
        // Rebuild from base + fresh edits so removed edits also revert cleanly.
        const base: WarehouseData = {} as WarehouseData;
        for (const level of levels) base[level] = buildWarehouseLevel(level);
        const applied = applyEditsToWarehouse(base, fresh);
        _warehouseCache = applied;
        setWarehouseState(applied);
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);

  const currentProducts = openDay && openGroup ? warehouse[activeLevel][openDay][openGroup] : [];

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, target: 'add' | 'edit') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!isSuper) { toast.error('Only Super Admin can upload product photos'); return; }
    const url = await uploadProductImage(file);
    if (!url) return;
    if (target === 'add') {
      setNewProduct(p => ({ ...p, image: url }));
      toast.success('Photo uploaded');
      return;
    }
    if (editProduct && openDay && openGroup) {
      const nextName = editForm.name.trim() || editProduct.name;
      const nextPrice = parseFloat(editForm.price);
      const nextCommission = parseFloat(editForm.commission);
      const price = isNaN(nextPrice) ? editProduct.price : nextPrice;
      const commission = isNaN(nextCommission) ? editProduct.commission : nextCommission;
      const description = editForm.description ?? editProduct.description;
      const saved = await saveWarehouseEdit({
        id: editProduct.id,
        level: activeLevel,
        day: openDay,
        grp: openGroup,
        name: nextName,
        image: url,
        price,
        description,
        commission,
        is_deleted: false,
        is_added: false,
      });
      if (!saved) { toast.error('Photo could not be saved to the server'); return; }
      setEditForm(p => ({ ...p, image: url }));
      setWarehouse(prev => {
        const updated: WarehouseData = JSON.parse(JSON.stringify(prev));
        updated[activeLevel][openDay][openGroup] = updated[activeLevel][openDay][openGroup].map(p =>
          p.id === editProduct.id ? { ...p, image: url } : p
        );
        return updated;
      });
      invalidateWarehouseEditsCache();
      toast.success('Photo saved');
    } else {
      setEditForm(p => ({ ...p, image: url }));
      toast.success('Photo uploaded');
    }
  };

  const openEdit = (product: Product) => {
    setEditProduct(product);
    setEditForm({
      name: product.name,
      image: product.image,
      price: product.price.toString(),
      description: product.description,
      commission: product.commission.toString(),
    });
  };

  const handleEditSave = async () => {
    if (!editProduct || !openDay || !openGroup) return;
    const price = parseFloat(editForm.price);
    const commission = parseFloat(editForm.commission);
    if (isNaN(price) || price < 0) { toast.error('Invalid price'); return; }
    if (isNaN(commission) || commission < 0) { toast.error('Invalid commission'); return; }
    const nextName = editForm.name.trim() || editProduct.name;
    const nextImage = editForm.image.trim() || uniqueProductPhoto(`manual-edit-${editProduct.id}`);
    const duplicateError = getLevelDuplicateError(warehouse[activeLevel], { id: editProduct.id, name: nextName, image: nextImage });
    if (duplicateError) { toast.error(duplicateError); return; }

    const saved = await saveWarehouseEdit({
      id: editProduct.id,
      level: activeLevel,
      day: openDay,
      grp: openGroup,
      name: nextName,
      image: nextImage,
      price,
      description: editForm.description,
      commission,
      is_deleted: false,
      is_added: false,
    });
    if (!saved) { toast.error('Product changes could not be saved to the server'); return; }
    setWarehouse(prev => {
      const updated: WarehouseData = JSON.parse(JSON.stringify(prev));
      updated[activeLevel][openDay][openGroup] = updated[activeLevel][openDay][openGroup].map(p =>
        p.id === editProduct.id
          ? { ...p, name: nextName, image: nextImage, price, description: editForm.description, commission }
          : p
      );
      return updated;
    });
    toast.success('Product updated');
    setEditProduct(null);
  };

  const handleDelete = async (id: string, day: number, group: 'a' | 'b') => {
    // Find the product to get its info for DB record
    const product = warehouse[activeLevel][day][group].find(p => p.id === id);
    const saved = await saveWarehouseEdit({
      id,
      level: activeLevel,
      day,
      grp: group,
      name: product?.name || '',
      image: product?.image || '',
      price: product?.price || 0,
      description: product?.description || '',
      commission: product?.commission || 0,
      is_deleted: true,
      is_added: false,
    });
    if (!saved) { toast.error('Product could not be removed from the server'); return; }
    setWarehouse(prev => {
      const updated: WarehouseData = JSON.parse(JSON.stringify(prev));
      updated[activeLevel][day][group] = updated[activeLevel][day][group].filter(p => p.id !== id);
      return updated;
    });
    toast.success('Product removed');
  };

  const handleAdd = async () => {
    const price = parseFloat(newProduct.price);
    const commission = parseFloat(newProduct.commission);
    if (!newProduct.name.trim()) { toast.error('Name required'); return; }
    if (isNaN(price) || price < 0) { toast.error('Invalid price'); return; }
    const name = newProduct.name.trim();
    const image = newProduct.image.trim() || uniqueProductPhoto(`manual-add-${Date.now()}`);
    const duplicateError = getLevelDuplicateError(warehouse[activeLevel], { name, image });
    if (duplicateError) { toast.error(duplicateError); return; }

    const product: Product = {
      id: `added-${Date.now()}`,
      name,
      image,
      price,
      description: newProduct.description,
      commission: isNaN(commission) ? 0.5 : commission,
      assigned: 0,
      total: 0,
    };

    const saved = await saveWarehouseEdit({
      id: product.id,
      level: activeLevel,
      day: addDay,
      grp: addGroup,
      name: product.name,
      image: product.image,
      price: product.price,
      description: product.description,
      commission: product.commission,
      is_deleted: false,
      is_added: true,
    });
    if (!saved) { toast.error('Product could not be added to the server'); return; }
    setWarehouse(prev => {
      const updated: WarehouseData = JSON.parse(JSON.stringify(prev));
      updated[activeLevel][addDay][addGroup] = [...updated[activeLevel][addDay][addGroup], product];
      return updated;
    });
    toast.success('Product added');
    setNewProduct({ name: '', image: '', price: '', description: '', commission: '0.5' });
    setAddDialog(false);
  };

  const profit = (price: number, comm: number) => ((price * comm) / 100).toFixed(2);

  // Bulk image upload: replace product images sequentially based on selection order
  const toggleBulkSelect = (id: string) => {
    setBulkSelection(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };
  const exitBulkMode = () => { setBulkMode(false); setBulkSelection([]); };

  const handleBulkFiles = async (e: React.ChangeEvent<HTMLInputElement>, day: number, group: 'a' | 'b') => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    if (!isSuper) { toast.error('Only Super Admin can upload product photos'); return; }
    if (bulkSelection.length === 0) { toast.error('Select products first (in selection order)'); return; }
    const count = Math.min(files.length, bulkSelection.length);
    toast.message(`Uploading ${count} image${count === 1 ? '' : 's'}...`);
    const uploadedUrls = await Promise.all(files.slice(0, count).map(uploadProductImage));
    const dataUrls = uploadedUrls.filter((u): u is string => !!u);
    if (dataUrls.length === 0) { toast.error('All uploads failed'); return; }
    const products = warehouse[activeLevel][day][group];
    const replacements: { id: string; image: string; product: Product }[] = [];
    for (let i = 0; i < dataUrls.length; i++) {
      const id = bulkSelection[i];
      const product = products.find(p => p.id === id);
      if (!product) continue;
      replacements.push({ id, image: dataUrls[i], product });
    }
    const saved = await saveWarehouseEdits(replacements.map(r => ({
        id: r.id,
        level: activeLevel,
        day,
        grp: group,
        name: r.product.name,
        image: r.image,
        price: r.product.price,
        description: r.product.description,
        commission: r.product.commission,
        is_deleted: false,
        is_added: false,
      })));
    if (!saved) { toast.error('Product images could not be saved to the server'); return; }
    setWarehouse(prev => {
      const updated: WarehouseData = JSON.parse(JSON.stringify(prev));
      updated[activeLevel][day][group] = updated[activeLevel][day][group].map(p => {
        const r = replacements.find(x => x.id === p.id);
        return r ? { ...p, image: r.image } : p;
      });
      return updated;
    });
    toast.success(`Replaced ${replacements.length} image${replacements.length === 1 ? '' : 's'}`);
    invalidateWarehouseEditsCache();
    exitBulkMode();
  };

  // Premium product handlers
  const persistPremium = async (items: PremiumProduct[]): Promise<boolean> => {
    const previous = premiumProducts;
    const updated = { ...premiumProducts, [activeLevel]: items };
    setPremiumProducts(updated);
    try {
      await savePremiumWarehouse(updated);
      return true;
    } catch (error) {
      console.error('Unable to save premium warehouse settings:', error);
      setPremiumProducts(previous);
      toast.error('Premium warehouse changes could not be saved to the server.');
      return false;
    }
  };

  const handlePremiumFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, target: 'add' | 'edit' | 'add2' | 'edit2') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!isSuper) { toast.error('Only Super Admin can upload product photos'); return; }
    const url = await uploadProductImage(file);
    if (!url) return;
    if (target === 'add') setNewPremium(p => ({ ...p, image: url }));
    else if (target === 'add2') setNewPremium(p => ({ ...p, image2: url }));
    else if (target === 'edit' || target === 'edit2') {
      const key = target === 'edit' ? 'image' : 'image2';
      if (editPremium) {
        const saved = await persistPremium(premiumProducts[activeLevel].map(p =>
          p.id === editPremium.id ? { ...p, [key]: url } : p
        ));
        if (!saved) return;
      }
      setEditPremiumForm(p => ({ ...p, [key]: url }));
    }
    toast.success('Photo uploaded');
  };

  const openPremiumEdit = (p: PremiumProduct) => {
    setEditPremium(p);
    setEditPremiumForm({ name: p.name, image: p.image, price: p.price.toString(), commission: p.commission.toString(), description: p.description, name2: p.name2 || '', image2: p.image2 || '', price2: (p.price2 || 0).toString() });
  };

  const handlePremiumEditSave = async () => {
    if (!editPremium) return;
    const price = parseFloat(editPremiumForm.price);
    const price2 = parseFloat(editPremiumForm.price2);
    const commission = parseFloat(editPremiumForm.commission);
    if (isNaN(price) || price < 0) { toast.error('Invalid price for Product 1'); return; }
    if (isNaN(price2) || price2 < 0) { toast.error('Invalid price for Product 2'); return; }
    if (isNaN(commission) || commission < 0) { toast.error('Invalid commission'); return; }
    const saved = await persistPremium(premiumProducts[activeLevel].map(p =>
      p.id === editPremium.id ? { ...p, name: editPremiumForm.name.trim() || p.name, image: editPremiumForm.image, price, commission, description: editPremiumForm.description, name2: editPremiumForm.name2.trim() || p.name2, image2: editPremiumForm.image2, price2 } : p
    ));
    if (!saved) return;
    toast.success('Premium product updated');
    setEditPremium(null);
  };

  const handlePremiumDelete = async (id: string) => {
    if (await persistPremium(premiumProducts[activeLevel].filter(p => p.id !== id))) {
      toast.success('Premium product removed');
    }
  };

  const handlePremiumAdd = async () => {
    if (!newPremium.name.trim()) { toast.error('Product 1 name required'); return; }
    if (!newPremium.name2.trim()) { toast.error('Product 2 name required'); return; }
    const price = parseFloat(newPremium.price);
    const price2 = parseFloat(newPremium.price2);
    const commission = parseFloat(newPremium.commission);
    if (isNaN(price) || price < 0) { toast.error('Invalid price for Product 1'); return; }
    if (isNaN(price2) || price2 < 0) { toast.error('Invalid price for Product 2'); return; }
    const saved = await persistPremium([...premiumProducts[activeLevel], {
      id: `premium-${Date.now()}`, name: newPremium.name.trim(), image: newPremium.image,
      price, commission: isNaN(commission) ? 5 : commission, description: newPremium.description,
      name2: newPremium.name2.trim(), image2: newPremium.image2, price2,
    }]);
    if (!saved) return;
    toast.success('Premium product added');
    setNewPremium({ name: '', image: '', price: '', commission: '', description: '', name2: '', image2: '', price2: '' });
    setAddPremiumOpen(false);
  };

  // Bulk image replacement for premium combos: select slots in order, then upload files
  const handlePremiumBulkFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    if (!isSuper) { toast.error('Only Super Admin can upload product photos'); return; }
    if (premiumBulkSelection.length === 0) { toast.error('Select combo image slots first (in order)'); return; }
    const count = Math.min(files.length, premiumBulkSelection.length);
    toast.message(`Uploading ${count} image${count === 1 ? '' : 's'}...`);
    const uploadedUrls = await Promise.all(files.slice(0, count).map(uploadProductImage));
    const dataUrls = uploadedUrls.map((u, i) => ({ url: u, sel: premiumBulkSelection[i] })).filter(x => !!x.url) as { url: string; sel: { id: string; slot: 'image' | 'image2' } }[];
    if (dataUrls.length === 0) { toast.error('All uploads failed'); return; }
    const updated = premiumProducts[activeLevel].map(p => {
      const matches = dataUrls.filter(x => x.sel.id === p.id);
      if (matches.length === 0) return p;
      const next = { ...p };
      for (const m of matches) next[m.sel.slot] = m.url;
      return next;
    });
    if (!(await persistPremium(updated))) return;
    toast.success(`Replaced ${dataUrls.length} combo image${dataUrls.length === 1 ? '' : 's'}`);
    exitPremiumBulkMode();
  };

  const renderProductGrid = (products: Product[], day: number, group: 'a' | 'b') => (
    <>
      <div className="flex flex-wrap justify-end gap-2 mb-2 items-center">
        {bulkMode ? (
          <>
            <span className="text-xs text-muted-foreground mr-auto">
              {bulkSelection.length} selected · tap products in order, then upload
            </span>
            <input
              ref={bulkFileRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={e => handleBulkFiles(e, day, group)}
            />
            <Button
              size="sm"
              variant="outline"
              className="text-xs"
              disabled={bulkSelection.length === 0}
              onClick={() => bulkFileRef.current?.click()}
            >
              <Upload className="h-3 w-3 mr-1" /> Upload {bulkSelection.length || ''} Image{bulkSelection.length === 1 ? '' : 's'}
            </Button>
            <Button size="sm" variant="ghost" className="text-xs" onClick={exitBulkMode}>
              <X className="h-3 w-3 mr-1" /> Cancel
            </Button>
          </>
        ) : (
          <>
            <Button size="sm" variant="outline" onClick={() => { setBulkMode(true); setBulkSelection([]); }} className="text-xs">
              <Upload className="h-3 w-3 mr-1" /> Bulk Replace Photos
            </Button>
            <Button size="sm" onClick={() => { setAddDay(day); setAddGroup(group); setAddDialog(true); }} className="text-xs">
              <Plus className="h-3 w-3 mr-1" /> Add Product
            </Button>
          </>
        )}
      </div>
      {products.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground text-sm">No products in this group yet.</div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
          {products.map(p => {
            const selIdx = bulkSelection.indexOf(p.id);
            const isSelected = selIdx >= 0;
            return (
            <div
              key={p.id}
              className={`rounded-xl border bg-card shadow-sm flex flex-col overflow-hidden relative transition-all ${bulkMode ? 'cursor-pointer hover:ring-2 hover:ring-primary/40' : ''} ${isSelected ? 'ring-2 ring-primary' : ''}`}
              onClick={bulkMode ? () => toggleBulkSelect(p.id) : undefined}
            >
              {bulkMode && (
                <div className={`absolute top-2 left-2 z-10 h-6 w-6 rounded-full flex items-center justify-center text-[11px] font-bold shadow ${isSelected ? 'bg-primary text-primary-foreground' : 'bg-background/90 border border-border text-muted-foreground'}`}>
                  {isSelected ? selIdx + 1 : ''}
                </div>
              )}
              <div className="aspect-[4/3] bg-muted flex items-center justify-center overflow-hidden">
                {p.image ? (
                  <img src={p.image} alt={p.name} className="w-full h-full object-cover" />
                ) : (
                  <ImageIcon className="h-10 w-10 text-muted-foreground/40" />
                )}
              </div>
              <div className="p-3 space-y-1 flex-1">
                <p
                  className="text-sm font-semibold truncate cursor-pointer hover:text-primary select-none"
                  title="Double-click to search on Google"
                  onDoubleClick={() => window.open(`https://www.google.com/search?q=${encodeURIComponent(p.name)}`, '_blank', 'noopener,noreferrer')}
                >{p.name}</p>
                <p className="text-sm font-bold text-primary">${p.price}</p>
                <p className="text-xs text-accent">{p.commission}% comm</p>
                <div className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Users className="h-3 w-3" /> {p.assigned}/{p.total}
                </div>
              </div>
              {!bulkMode && (
              <div className="border-t flex">
                <button className="flex-1 py-2 text-xs text-muted-foreground hover:bg-muted/50 transition-colors" />
                <button onClick={() => openEdit(p)} className="flex-1 py-2 flex items-center justify-center text-xs text-muted-foreground hover:bg-muted/50 border-x transition-colors">
                  <Edit className="h-3.5 w-3.5" />
                </button>
                <button onClick={() => handleDelete(p.id, day, group)} className="flex-1 py-2 flex items-center justify-center text-xs text-destructive hover:bg-destructive/10 transition-colors">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              )}
            </div>
            );
          })}
        </div>
      )}
    </>
  );

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-bold">Product Warehouse</h1>
      </div>

      {/* Level tabs */}
      <Tabs value={activeLevel} onValueChange={v => { setActiveLevel(v as MembershipLevel); setOpenDay(null); setOpenGroup(null); }}>
        <TabsList className="w-full grid grid-cols-6">
          {levels.map(l => (
            <TabsTrigger key={l} value={l} className="text-xs">{MEMBERSHIP_LABELS[l]}</TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {/* Collapsible Days -> Groups -> Products */}
      <div className="space-y-2">
        {Array.from({ length: levelConfig[activeLevel].dayCount }, (_, i) => i + 1).map(day => {
          const dayData = warehouse[activeLevel]?.[day] ?? { a: [], b: [] };
          return (
          <Collapsible
            key={day}
            open={openDay === day}
            onOpenChange={(isOpen) => { setOpenDay(isOpen ? day : null); setOpenGroup(null); }}
          >
            <CollapsibleTrigger asChild>
              <Button
                variant={openDay === day ? 'default' : 'outline'}
                className="w-full justify-between text-sm font-semibold"
              >
                <span>Day {day}</span>
                <span className="text-xs opacity-70">
                  {dayData.a.length + dayData.b.length} products
                </span>
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="pl-4 pt-2 space-y-2">
              {(['a', 'b'] as const).map(group => (
                <Collapsible
                  key={group}
                  open={openDay === day && openGroup === group}
                  onOpenChange={(isOpen) => setOpenGroup(isOpen ? group : null)}
                >
                  <CollapsibleTrigger asChild>
                    <Button
                      variant={openGroup === group ? 'secondary' : 'ghost'}
                      className="w-full justify-between text-sm"
                      size="sm"
                    >
                      <span>Group {group.toUpperCase()}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {(dayData[group] ?? []).length} items
                      </Badge>
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="pt-3 pb-2">
                    {renderProductGrid(dayData[group] ?? [], day, group)}
                  </CollapsibleContent>
                </Collapsible>
              ))}
            </CollapsibleContent>
          </Collapsible>
          );
        })}
      </div>

      {/* Premium Products Section */}
      <Collapsible>
        <CollapsibleTrigger asChild>
          <Button variant="outline" className="w-full justify-between text-sm font-semibold">
            <span>⭐ Premium Products — {MEMBERSHIP_LABELS[activeLevel]}</span>
            <span className="text-xs opacity-70">{(premiumProducts[activeLevel] ?? []).length} products</span>
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="pt-3 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">
              {premiumBulkMode
                ? `${premiumBulkSelection.length} slot${premiumBulkSelection.length === 1 ? '' : 's'} selected · tap combo photos in order, then upload`
                : 'High-value products assigned during task creation'}
            </p>
            <div className="flex items-center gap-2">
              {premiumBulkMode ? (
                <>
                  <input
                    ref={premiumBulkFileRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={handlePremiumBulkFiles}
                  />
                  <Button
                    size="sm"
                    disabled={premiumBulkSelection.length === 0 || !isSuper}
                    onClick={() => premiumBulkFileRef.current?.click()}
                    className="gap-1"
                  >
                    <Upload className="h-3 w-3" /> Upload {premiumBulkSelection.length || ''} Image{premiumBulkSelection.length === 1 ? '' : 's'}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={exitPremiumBulkMode}>Cancel</Button>
                </>
              ) : (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if (!isSuper) { toast.error('Only Super Admin can bulk upload'); return; }
                      if (premiumProducts[activeLevel].length === 0) { toast.error('Add a premium combo first'); return; }
                      setPremiumBulkMode(true);
                    }}
                    className="gap-1"
                    title="Select combo photos to replace, then upload images in the same order"
                  >
                    <Upload className="h-3 w-3" /> Bulk Upload
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => setAddPremiumOpen(true)}
                    className="gap-1"
                  >
                    <Plus className="h-3 w-3" /> Add Premium
                  </Button>
                </>
              )}
            </div>
          </div>
          {premiumProducts[activeLevel].length === 0 ? (
            <div className="text-center py-8 text-muted-foreground text-sm border rounded-xl">No premium products for {MEMBERSHIP_LABELS[activeLevel]} level.</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {premiumProducts[activeLevel].map(p => {
                const sel1 = premiumBulkSelection.findIndex(s => s.id === p.id && s.slot === 'image');
                const sel2 = premiumBulkSelection.findIndex(s => s.id === p.id && s.slot === 'image2');
                return (
                <div key={p.id} className="rounded-xl border-2 border-amber-400/30 bg-gradient-to-b from-amber-50/50 to-card dark:from-amber-950/20 shadow-sm flex flex-col overflow-hidden">
                  <Badge className="mx-3 mt-3 w-fit bg-amber-500 text-white text-[9px]">PREMIUM COMBO</Badge>
                  {/* Product 1 */}
                  <div className="flex items-start gap-3 px-3 pt-2 pb-2 border-b border-amber-400/15">
                    <button
                      type="button"
                      onClick={premiumBulkMode ? () => togglePremiumBulkSelect(p.id, 'image') : undefined}
                      className={`w-20 h-20 rounded-lg bg-muted flex items-center justify-center overflow-hidden flex-shrink-0 relative ${premiumBulkMode ? 'cursor-pointer hover:ring-2 hover:ring-primary/40' : 'cursor-default'} ${sel1 >= 0 ? 'ring-2 ring-primary' : ''}`}
                    >
                      {p.image ? <img src={p.image} alt={p.name} className="w-full h-full object-cover" /> : <ImageIcon className="h-8 w-8 text-muted-foreground/40" />}
                      {sel1 >= 0 && (
                        <span className="absolute top-1 left-1 bg-primary text-primary-foreground text-[10px] font-bold w-5 h-5 rounded-full flex items-center justify-center">{sel1 + 1}</span>
                      )}
                    </button>
                    <div className="space-y-0.5 min-w-0 flex-1">
                      <p
                        className="text-sm font-semibold truncate cursor-pointer hover:text-primary select-none"
                        title="Double-click to search on Google"
                        onDoubleClick={() => window.open(`https://www.google.com/search?q=${encodeURIComponent(p.name)}`, '_blank', 'noopener,noreferrer')}
                      >{p.name}</p>
                      <p className="text-sm font-bold text-primary">${p.price.toLocaleString()}</p>
                      <p className="text-xs text-muted-foreground">Profit: ${profit(p.price, p.commission)}</p>
                    </div>
                  </div>
                  {/* Product 2 */}
                  <div className="flex items-start gap-3 px-3 pt-2 pb-2">
                    <button
                      type="button"
                      onClick={premiumBulkMode ? () => togglePremiumBulkSelect(p.id, 'image2') : undefined}
                      className={`w-20 h-20 rounded-lg bg-muted flex items-center justify-center overflow-hidden flex-shrink-0 relative ${premiumBulkMode ? 'cursor-pointer hover:ring-2 hover:ring-primary/40' : 'cursor-default'} ${sel2 >= 0 ? 'ring-2 ring-primary' : ''}`}
                    >
                      {p.image2 ? <img src={p.image2} alt={p.name2} className="w-full h-full object-cover" /> : <ImageIcon className="h-8 w-8 text-muted-foreground/40" />}
                      {sel2 >= 0 && (
                        <span className="absolute top-1 left-1 bg-primary text-primary-foreground text-[10px] font-bold w-5 h-5 rounded-full flex items-center justify-center">{sel2 + 1}</span>
                      )}
                    </button>
                    <div className="space-y-0.5 min-w-0 flex-1">
                      <p
                        className="text-sm font-semibold truncate cursor-pointer hover:text-primary select-none"
                        title="Double-click to search on Google"
                        onDoubleClick={() => window.open(`https://www.google.com/search?q=${encodeURIComponent(p.name2 || '')}`, '_blank', 'noopener,noreferrer')}
                      >{p.name2 || 'Product 2'}</p>
                      <p className="text-sm font-bold text-primary">${(p.price2 || 0).toLocaleString()}</p>
                      <p className="text-xs text-muted-foreground">Profit: ${profit(p.price2 || 0, p.commission)}</p>
                    </div>
                  </div>
                  {/* Shared info */}
                  <div className="px-3 pb-2">
                    <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">{p.commission}% commission (shared)</p>
                    <p className="text-xs text-muted-foreground font-semibold">Combined: ${(p.price + (p.price2 || 0)).toLocaleString()} · Total Profit: ${profit(p.price + (p.price2 || 0), p.commission)}</p>
                  </div>
                  <div className="border-t flex">
                    <button onClick={() => openPremiumEdit(p)} className="flex-1 py-2 flex items-center justify-center text-xs text-muted-foreground hover:bg-muted/50 transition-colors"><Edit className="h-3.5 w-3.5 mr-1" />Edit</button>
                    <button onClick={() => handlePremiumDelete(p.id)} className="flex-1 py-2 flex items-center justify-center text-xs text-destructive hover:bg-destructive/10 border-l transition-colors"><Trash2 className="h-3.5 w-3.5 mr-1" />Delete</button>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </CollapsibleContent>
      </Collapsible>

      {/* Edit Dialog */}
      <Dialog open={!!editProduct} onOpenChange={() => setEditProduct(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Edit Product</DialogTitle>
            <DialogDescription>Update product details</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Product Name</Label>
              <Input value={editForm.name} onChange={e => setEditForm(p => ({ ...p, name: e.target.value }))} placeholder="Product name" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Poster Photo/Video URL</Label>
              <Input value={editForm.image} onChange={e => setEditForm(p => ({ ...p, image: e.target.value }))} placeholder="https://..." />
              <input ref={editFileRef} type="file" accept="image/*" className="hidden" onChange={e => handleFileUpload(e, 'edit')} />
              <Button size="sm" variant="outline" disabled={!isSuper} className="text-xs w-full" onClick={() => editFileRef.current?.click()}>
                {isSuper ? 'Upload Image (saves instantly)' : 'Only Super Admin can replace photo'}
              </Button>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Description</Label>
              <Textarea value={editForm.description} onChange={e => setEditForm(p => ({ ...p, description: e.target.value }))} rows={3} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Amount ($)</Label>
                <Input type="number" min="0" step="0.01" value={editForm.price} onChange={e => setEditForm(p => ({ ...p, price: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Commission (%)</Label>
                <Input type="number" min="0" step="0.1" value={editForm.commission} onChange={e => setEditForm(p => ({ ...p, commission: e.target.value }))} />
              </div>
            </div>
            <p className="text-xs text-accent font-medium">
              Profit: ${profit(parseFloat(editForm.price) || 0, parseFloat(editForm.commission) || 0)}
            </p>
          </div>
          <DialogFooter>
            <Button className="w-full" onClick={handleEditSave}>Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Dialog */}
      <Dialog open={addDialog} onOpenChange={setAddDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Add Product</DialogTitle>
            <DialogDescription>Day {addDay}, Group {addGroup.toUpperCase()} — {MEMBERSHIP_LABELS[activeLevel]}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Product Name</Label>
              <Input value={newProduct.name} onChange={e => setNewProduct(p => ({ ...p, name: e.target.value }))} placeholder="Product name" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Image URL</Label>
              <Input value={newProduct.image} onChange={e => setNewProduct(p => ({ ...p, image: e.target.value }))} placeholder="https://..." />
              <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={e => handleFileUpload(e, 'add')} />
              <Button size="sm" variant="outline" disabled={!isSuper} className="text-xs w-full" onClick={() => fileInputRef.current?.click()}>
                {isSuper ? 'Upload Image' : 'Only Super Admin can upload photo'}
              </Button>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Description</Label>
              <Textarea value={newProduct.description} onChange={e => setNewProduct(p => ({ ...p, description: e.target.value }))} rows={3} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Price ($)</Label>
                <Input type="number" min="0" step="0.01" value={newProduct.price} onChange={e => setNewProduct(p => ({ ...p, price: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Commission (%)</Label>
                <Input type="number" min="0" step="0.1" value={newProduct.commission} onChange={e => setNewProduct(p => ({ ...p, commission: e.target.value }))} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setAddDialog(false)}>Cancel</Button>
            <Button size="sm" onClick={handleAdd}>Add Product</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Premium Edit Dialog */}
      <Dialog open={!!editPremium} onOpenChange={() => setEditPremium(null)}>
        <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Edit Premium Combo</DialogTitle><DialogDescription>Update both products in this combo</DialogDescription></DialogHeader>
          <div className="space-y-4">
            <p className="text-xs font-bold text-amber-600 uppercase">Product 1</p>
            <div className="space-y-1"><Label className="text-xs">Name</Label><Input value={editPremiumForm.name} onChange={e => setEditPremiumForm(p => ({ ...p, name: e.target.value }))} /></div>
            <div className="space-y-1">
              <Label className="text-xs">Image</Label>
              <Input value={editPremiumForm.image} onChange={e => setEditPremiumForm(p => ({ ...p, image: e.target.value }))} placeholder="https://..." />
              <input ref={editPremiumFileRef} type="file" accept="image/*" className="hidden" onChange={e => handlePremiumFileUpload(e, 'edit')} />
              <Button size="sm" variant="outline" disabled={!isSuper} className="text-xs w-full" onClick={() => editPremiumFileRef.current?.click()}>{isSuper ? 'Upload Image' : 'Super Admin only'}</Button>
            </div>
            <div className="space-y-1"><Label className="text-xs">Price ($)</Label><Input type="number" min="0" step="0.01" value={editPremiumForm.price} onChange={e => setEditPremiumForm(p => ({ ...p, price: e.target.value }))} /></div>
            <p className="text-xs text-muted-foreground">Profit: ${profit(parseFloat(editPremiumForm.price) || 0, parseFloat(editPremiumForm.commission) || 0)}</p>

            <div className="border-t pt-3" />
            <p className="text-xs font-bold text-amber-600 uppercase">Product 2</p>
            <div className="space-y-1"><Label className="text-xs">Name</Label><Input value={editPremiumForm.name2} onChange={e => setEditPremiumForm(p => ({ ...p, name2: e.target.value }))} /></div>
            <div className="space-y-1">
              <Label className="text-xs">Image</Label>
              <Input value={editPremiumForm.image2} onChange={e => setEditPremiumForm(p => ({ ...p, image2: e.target.value }))} placeholder="https://..." />
              <input ref={editPremiumFile2Ref} type="file" accept="image/*" className="hidden" onChange={e => handlePremiumFileUpload(e, 'edit2')} />
              <Button size="sm" variant="outline" disabled={!isSuper} className="text-xs w-full" onClick={() => editPremiumFile2Ref.current?.click()}>{isSuper ? 'Upload Image' : 'Super Admin only'}</Button>
            </div>
            <div className="space-y-1"><Label className="text-xs">Price ($)</Label><Input type="number" min="0" step="0.01" value={editPremiumForm.price2} onChange={e => setEditPremiumForm(p => ({ ...p, price2: e.target.value }))} /></div>
            <p className="text-xs text-muted-foreground">Profit: ${profit(parseFloat(editPremiumForm.price2) || 0, parseFloat(editPremiumForm.commission) || 0)}</p>

            <div className="border-t pt-3" />
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label className="text-xs">Commission % (shared)</Label><Input type="number" min="0" step="0.1" value={editPremiumForm.commission} onChange={e => setEditPremiumForm(p => ({ ...p, commission: e.target.value }))} /></div>
              <div className="space-y-1"><Label className="text-xs">Description</Label><Input value={editPremiumForm.description} onChange={e => setEditPremiumForm(p => ({ ...p, description: e.target.value }))} /></div>
            </div>
          </div>
          <DialogFooter><Button className="w-full" onClick={handlePremiumEditSave}>Save Changes</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Premium Add Dialog */}
      <Dialog open={addPremiumOpen} onOpenChange={setAddPremiumOpen}>
        <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Add Premium Combo</DialogTitle><DialogDescription>{MEMBERSHIP_LABELS[activeLevel]} — Two products submitted as one package</DialogDescription></DialogHeader>
          <div className="space-y-4">
            <p className="text-xs font-bold text-amber-600 uppercase">Product 1</p>
            <div className="space-y-1"><Label className="text-xs">Name</Label><Input value={newPremium.name} onChange={e => setNewPremium(p => ({ ...p, name: e.target.value }))} placeholder="Product 1 name" /></div>
            <div className="space-y-1">
              <Label className="text-xs">Image</Label>
              <Input value={newPremium.image} onChange={e => setNewPremium(p => ({ ...p, image: e.target.value }))} placeholder="https://..." />
              <input ref={premiumFileRef} type="file" accept="image/*" className="hidden" onChange={e => handlePremiumFileUpload(e, 'add')} />
              <Button size="sm" variant="outline" disabled={!isSuper} className="text-xs w-full" onClick={() => premiumFileRef.current?.click()}>{isSuper ? 'Upload Image' : 'Super Admin only'}</Button>
            </div>
            <div className="space-y-1"><Label className="text-xs">Price ($)</Label><Input type="number" min="0" step="0.01" value={newPremium.price} onChange={e => setNewPremium(p => ({ ...p, price: e.target.value }))} /></div>

            <div className="border-t pt-3" />
            <p className="text-xs font-bold text-amber-600 uppercase">Product 2</p>
            <div className="space-y-1"><Label className="text-xs">Name</Label><Input value={newPremium.name2} onChange={e => setNewPremium(p => ({ ...p, name2: e.target.value }))} placeholder="Product 2 name" /></div>
            <div className="space-y-1">
              <Label className="text-xs">Image</Label>
              <Input value={newPremium.image2} onChange={e => setNewPremium(p => ({ ...p, image2: e.target.value }))} placeholder="https://..." />
              <input ref={premiumFile2Ref} type="file" accept="image/*" className="hidden" onChange={e => handlePremiumFileUpload(e, 'add2')} />
              <Button size="sm" variant="outline" disabled={!isSuper} className="text-xs w-full" onClick={() => premiumFile2Ref.current?.click()}>{isSuper ? 'Upload Image' : 'Super Admin only'}</Button>
            </div>
            <div className="space-y-1"><Label className="text-xs">Price ($)</Label><Input type="number" min="0" step="0.01" value={newPremium.price2} onChange={e => setNewPremium(p => ({ ...p, price2: e.target.value }))} /></div>

            <div className="border-t pt-3" />
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label className="text-xs">Commission % (shared)</Label><Input type="number" min="0" step="0.1" value={newPremium.commission} onChange={e => setNewPremium(p => ({ ...p, commission: e.target.value }))} /></div>
              <div className="space-y-1"><Label className="text-xs">Description</Label><Input value={newPremium.description} onChange={e => setNewPremium(p => ({ ...p, description: e.target.value }))} /></div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setAddPremiumOpen(false)}>Cancel</Button>
            <Button size="sm" onClick={handlePremiumAdd}>Add Combo</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
