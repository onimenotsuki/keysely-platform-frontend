import { AvailabilityCalendar } from '@/components/AvailabilityCalendar';
import ContactOwnerButton from '@/components/ContactOwnerButton';
import ReviewsSection from '@/components/ReviewsSection';
import { AmenityBadge } from '@/components/features/spaces/AmenityBadge';
import { RelatedSpaces } from '@/components/features/spaces/RelatedSpaces';
import { MapboxProvider, isMapboxConfigured } from '@/components/map/MapboxProvider';
import { SpaceLocationMap } from '@/components/map/SpaceLocationMap';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { ShareDialog } from '@/components/ui/share-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { useBlockedHours } from '@/hooks/useBlockedHours';
import { useCreateBooking } from '@/hooks/useBookings';
import { useBookingsBySpace } from '@/hooks/useBookingsBySpace';
import { useIsFavorite, useToggleFavorite } from '@/hooks/useFavorites';
import { useLanguageRouting } from '@/hooks/useLanguageRouting';
import { useMarketplacePayment } from '@/hooks/useMarketplacePayment';
import { useSpace } from '@/hooks/useSpaces';
import { useTranslation } from '@/hooks/useTranslation';
import { formatCurrency } from '@/utils/formatCurrency';
import generateGoogleMapsLink from '@/utils/generateGoogleMapsLink';
import { addHours, differenceInMinutes, format, isBefore, isSameDay, parse } from 'date-fns';
import {
  BadgeCheck,
  ChevronRight,
  Clock,
  Grid3X3,
  Heart,
  MapPin,
  Maximize2,
  Share2,
  Star,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Footer } from '../components/layout/Footer';
import { Header } from '../components/layout/Header';

const DEFAULT_START_TIME = '09:00';
const DEFAULT_END_TIME = '17:00';
const DAY_KEYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const satisfies readonly string[];

type AvailabilitySchedule = Record<
  string,
  {
    start?: string | null;
    end?: string | null;
  } | null
>;

const getDayKeyFromDate = (date: Date) =>
  new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(date).toLowerCase();

const resolveAvailabilityTime = (availability: AvailabilitySchedule, type: 'start' | 'end') => {
  for (const key of DAY_KEYS) {
    const value = availability?.[key]?.[type];
    if (typeof value === 'string' && value.trim()) {
      return value;
    }
  }

  return type === 'start' ? DEFAULT_START_TIME : DEFAULT_END_TIME;
};

const SpaceDetail = () => {
  const { id } = useParams();
  const { user } = useAuth();
  const { toast } = useToast();
  const { t } = useTranslation();
  const { createLocalizedPath } = useLanguageRouting();
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(new Date());
  const [startTime, setStartTime] = useState(DEFAULT_START_TIME);
  const [endTime, setEndTime] = useState(DEFAULT_END_TIME);
  const [selectedSlot, setSelectedSlot] = useState<string>('');
  const [guestsCount, setGuestsCount] = useState(1);
  const [showFullDescription, setShowFullDescription] = useState(false);
  const [showAllAmenities, setShowAllAmenities] = useState(false);
  const [bookingTab, setBookingTab] = useState<'hourly' | 'daily' | 'weekly'>('hourly');

  const { data: space, isLoading } = useSpace(id || '');
  const { data: spaceBookings } = useBookingsBySpace(id || '');
  const {
    data: blockedHours = [],
    isLoading: isBlockedHoursLoading,
    isFetching: isBlockedHoursFetching,
  } = useBlockedHours(space?.id ?? null, selectedDate ?? new Date());
  const toggleFavorite = useToggleFavorite();
  const { data: isFavorite } = useIsFavorite(id || '');
  const createBooking = useCreateBooking();
  const { createPayment, isCreatingPayment } = useMarketplacePayment();

  const currency = space?.currency ?? 'MXN';

  const selectedDateKey = useMemo(
    () => (selectedDate ? format(selectedDate, 'yyyy-MM-dd') : null),
    [selectedDate]
  );

  const availability = useMemo(
    () => (space?.availability_hours ?? {}) as AvailabilitySchedule,
    [space]
  );

  const dayAvailability = useMemo(() => {
    if (!selectedDate) {
      return { start: DEFAULT_START_TIME, end: DEFAULT_END_TIME };
    }

    const dayKey = getDayKeyFromDate(selectedDate);
    const day = availability?.[dayKey];
    const start =
      (typeof day?.start === 'string' && day.start.trim()) ||
      resolveAvailabilityTime(availability, 'start');
    const end =
      (typeof day?.end === 'string' && day.end.trim()) ||
      resolveAvailabilityTime(availability, 'end');

    return { start, end };
  }, [availability, selectedDate]);

  const bookingsForDay = useMemo(() => {
    if (!selectedDateKey) return [];

    return (
      spaceBookings?.filter(
        (booking) =>
          booking.start_date === selectedDateKey &&
          (booking.status === 'confirmed' || booking.status === 'pending')
      ) ?? []
    );
  }, [spaceBookings, selectedDateKey]);

  const blockedHoursForDay = useMemo(
    () => blockedHours.filter((blockedHour) => blockedHour.blocked_date === selectedDateKey) ?? [],
    [blockedHours, selectedDateKey]
  );

  const unavailableSlots = useMemo(() => {
    if (!selectedDate) return new Set<string>();

    const unavailable = new Set<string>();

    for (const blockedHour of blockedHoursForDay) {
      unavailable.add(blockedHour.start_time);
    }

    for (const booking of bookingsForDay) {
      const slotStart = parse(booking.start_time, 'HH:mm', selectedDate);
      const slotEnd = parse(booking.end_time, 'HH:mm', selectedDate);
      let cursor = slotStart;

      while (cursor < slotEnd) {
        unavailable.add(format(cursor, 'HH:mm'));
        cursor = addHours(cursor, 1);
      }
    }

    return unavailable;
  }, [blockedHoursForDay, bookingsForDay, selectedDate]);

  const availableStartSlots = useMemo(() => {
    if (!selectedDate) return [];

    const dayStart = parse(dayAvailability.start, 'HH:mm', selectedDate);
    const dayEnd = parse(dayAvailability.end, 'HH:mm', selectedDate);
    const slots: string[] = [];
    const isTodaySelected = isSameDay(selectedDate, new Date());

    let cursor = dayStart;

    while (addHours(cursor, 1) <= dayEnd) {
      const slotKey = format(cursor, 'HH:mm');
      const slotDateTime = cursor;
      const isPastSlot = isTodaySelected && isBefore(slotDateTime, new Date());

      if (!unavailableSlots.has(slotKey) && !isPastSlot) {
        slots.push(slotKey);
      }

      cursor = addHours(cursor, 1);
    }

    return slots;
  }, [dayAvailability.end, dayAvailability.start, selectedDate, unavailableSlots]);

  useEffect(() => {
    if (!selectedDate) return;

    if (availableStartSlots.length === 0) {
      setSelectedSlot('');
      if (startTime) setStartTime('');
      if (endTime) setEndTime('');
      return;
    }

    if (!startTime || !availableStartSlots.includes(startTime)) {
      const nextSlot = availableStartSlots[0];
      setSelectedSlot(nextSlot);
      setStartTime(nextSlot);
      const startDateTime = parse(nextSlot, 'HH:mm', selectedDate);
      setEndTime(format(addHours(startDateTime, 1), 'HH:mm'));
    }
  }, [availableStartSlots, endTime, selectedDate, startTime]);

  const handleTimeSlotChange = (slot: string) => {
    if (!selectedDate) return;
    setSelectedSlot(slot);
    setStartTime(slot);
    const startDateTime = parse(slot, 'HH:mm', selectedDate);
    const endDateTime = addHours(startDateTime, 1);
    setEndTime(format(endDateTime, 'HH:mm'));
  };

  const computedTotalHours = useMemo(() => {
    if (!selectedDate || !startTime || !endTime) return 0;

    const startDateTime = parse(startTime, 'HH:mm', selectedDate);
    const endDateTime = parse(endTime, 'HH:mm', selectedDate);
    const minutes = differenceInMinutes(endDateTime, startDateTime);

    return minutes > 0 ? minutes / 60 : 0;
  }, [endTime, selectedDate, startTime]);

  const rawSubtotal = computedTotalHours * (space?.price_per_hour ?? 0);
  const subtotal = Math.round(rawSubtotal * 100) / 100;
  const serviceFee = Math.round(subtotal * 0.15);
  const totalDue = Math.round((subtotal + serviceFee) * 100) / 100;

  const availabilityLoading = isBlockedHoursLoading || isBlockedHoursFetching;

  const handleBooking = async () => {
    if (!user) {
      toast({ title: t('spaceDetail.pleaseSignIn'), variant: 'destructive' });
      return;
    }

    if (!selectedDate || !space || !id) return;
    if (!startTime || !endTime) {
      toast({ title: t('spaceDetail.noTimeSelected'), variant: 'destructive' });
      return;
    }

    if (!availableStartSlots.includes(startTime)) {
      toast({ title: t('spaceDetail.unavailableSelectedTime'), variant: 'destructive' });
      return;
    }

    const startDateTime = parse(startTime, 'HH:mm', selectedDate);
    const endDateTime = parse(endTime, 'HH:mm', selectedDate);
    const expectedEnd = addHours(startDateTime, 1);
    if (endDateTime.getTime() !== expectedEnd.getTime()) {
      toast({ title: t('spaceDetail.unavailableSelectedTime'), variant: 'destructive' });
      return;
    }
    const totalMinutes = differenceInMinutes(endDateTime, startDateTime);

    if (totalMinutes <= 0 || totalMinutes % 60 !== 0) {
      toast({ title: t('spaceDetail.unavailableSelectedTime'), variant: 'destructive' });
      return;
    }

    const now = new Date();
    const isTodaySelected = isSameDay(selectedDate, now);
    let cursor = startDateTime;

    while (cursor < endDateTime) {
      const slotKey = format(cursor, 'HH:mm');
      const isPastSlot = isTodaySelected && isBefore(cursor, now);

      if (unavailableSlots.has(slotKey) || isPastSlot) {
        toast({ title: t('spaceDetail.unavailableSelectedTime'), variant: 'destructive' });
        return;
      }

      cursor = addHours(cursor, 1);
    }

    const totalHoursSelected = totalMinutes / 60;
    const totalAmount = totalHoursSelected * space.price_per_hour;

    try {
      // First create the booking
      const booking = await createBooking.mutateAsync({
        space_id: id,
        start_date: selectedDate.toISOString().split('T')[0],
        end_date: selectedDate.toISOString().split('T')[0],
        start_time: startTime,
        end_time: endTime,
        total_hours: Math.round(totalHoursSelected),
        total_amount: totalAmount,
        currency,
        guests_count: guestsCount,
      });

      // Then create the marketplace payment session
      if (booking) {
        createPayment({
          booking_id: booking.id,
          space_id: id,
        });
      }
    } catch (error) {
      console.error('Booking error:', error);
      toast({ title: t('spaceDetail.failedBooking'), variant: 'destructive' });
    }
  };

  const handleToggleFavorite = () => {
    if (!user) {
      toast({ title: t('spaceDetail.signInFavorites'), variant: 'destructive' });
      return;
    }
    if (id) {
      toggleFavorite.mutate(id);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <div className="container mx-auto px-4 py-16">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2">
              <Skeleton className="w-full h-96 rounded-xl mb-8" />
              <Skeleton className="w-3/4 h-8 mb-4" />
              <Skeleton className="w-full h-32" />
            </div>
            <div className="lg:col-span-1">
              <Skeleton className="w-full h-96" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!space) {
    return (
      <div className="min-h-screen bg-background">
        <Header forceScrolled={true} />
        <div className="container mx-auto px-4 py-16 text-center">
          <h1 className="text-2xl font-bold mb-4">{t('spaceDetail.spaceNotFound')}</h1>
          <Link to="/explore">
            <Button>{t('spaceDetail.backToExplore')}</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Header forceScrolled={true} />

      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-6 max-w-7xl mt-16">
        {/* Image Gallery - Airbnb Style (moved above title) */}
        <div className="mb-6">
          <div className="relative grid grid-cols-4 grid-rows-2 gap-2 h-[50vh] max-h-[500px] rounded-xl overflow-hidden">
            {/* Main Image */}
            <button
              type="button"
              className="col-span-4 md:col-span-2 md:row-span-2 relative group cursor-pointer overflow-hidden focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <img
                src={space.images[0] || '/placeholder.svg'}
                alt={space.title}
                className="w-full h-full object-cover hover:brightness-95 transition-all"
                onError={(e) => {
                  const target = e.target as HTMLImageElement;
                  target.src = '/placeholder.svg';
                }}
              />
            </button>
            {/* Secondary Images */}
            {space.images.slice(1, 5).map((image, index) => (
              <button
                key={index + 1}
                type="button"
                className="col-span-2 md:col-span-1 relative group cursor-pointer overflow-hidden focus:outline-none focus:ring-2 focus:ring-primary"
              >
                <img
                  src={image}
                  alt={`View ${index + 2}`}
                  className="w-full h-full object-cover hover:brightness-95 transition-all"
                  onError={(e) => {
                    const target = e.target as HTMLImageElement;
                    target.src = '/placeholder.svg';
                  }}
                />
              </button>
            ))}
            {/* Show all photos overlay button */}
            {space.images.length > 5 && (
              <Button
                variant="outline"
                size="sm"
                className="absolute bottom-4 right-4 bg-white hover:bg-gray-50 text-foreground shadow-md flex items-center gap-2 z-10"
              >
                <Grid3X3 className="h-4 w-4" />
                {t('spaceDetail.showAllPhotos', { count: space.images.length })}
              </Button>
            )}
          </div>
        </div>

        {/* Title Section (below gallery) */}
        <div className="mb-8">
          {/* Verified Space badge */}
          <div className="flex items-center gap-1.5 mb-2">
            <BadgeCheck className="h-4 w-4 text-green-600" />
            <span className="text-sm font-medium text-green-700">
              {t('spaceDetail.verifiedSpace') || 'Verified Space'}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-foreground mb-3">{space.title}</h1>
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <div className="flex items-center gap-1">
              <MapPin className="h-4 w-4 text-muted-foreground" />
              <span className="text-muted-foreground">{space.city}</span>
            </div>
            <span className="text-muted-foreground">•</span>
            <div className="flex items-center gap-1">
              <Star className="h-4 w-4 fill-current text-yellow-500" />
              <span className="font-semibold">{space.rating}</span>
              <span className="text-muted-foreground">({space.total_reviews} reviews)</span>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <ShareDialog
                title={space.title}
                description={space.description}
                image={space.images[0]}
                location={`${space.city}, ${space.address}`}
                rating={space.rating}
                reviewCount={space.total_reviews}
                spaceType={space.categories?.name}
              >
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 text-foreground hover:bg-secondary rounded-full"
                >
                  <Share2 className="h-4 w-4" />
                </Button>
              </ShareDialog>
              <Button
                variant="ghost"
                size="icon"
                onClick={handleToggleFavorite}
                className="h-9 w-9 text-foreground hover:bg-secondary rounded-full"
              >
                <Heart className={`h-4 w-4 ${isFavorite ? 'fill-red-500 text-red-500' : ''}`} />
              </Button>
            </div>
          </div>
        </div>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-12">
          {/* Left Column - Main Content */}
          <div className="lg:col-span-2 space-y-8">
            {/* Host Info Header */}
            <div className="flex items-center justify-between pb-6 border-b">
              <Link
                to={createLocalizedPath(`/host/${space.owner_id}`)}
                className="group flex items-center gap-4"
              >
                <div className="w-14 h-14 rounded-full bg-primary flex items-center justify-center text-white font-semibold text-lg group-hover:bg-primary/90 transition-colors flex-shrink-0">
                  {(space.profiles?.full_name || 'H')[0]}
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-foreground group-hover:text-primary transition-colors">
                    {t('spaceDetail.hostedBy', { name: space.profiles?.full_name || 'Host' })}
                  </h2>
                  <span className="text-sm text-muted-foreground">{t('hostProfile.title')}</span>
                </div>
              </Link>
              <ContactOwnerButton
                spaceId={space.id}
                ownerId={space.owner_id}
                className="hidden sm:flex"
              />
            </div>

            {/* About this space */}
            <div className="pb-8 border-b">
              <h3 className="text-xl font-semibold text-foreground mb-4">
                {t('spaceDetail.aboutThisSpace') || 'About this space'}
              </h3>
              <div className="relative">
                <p
                  className={`text-foreground text-base leading-relaxed whitespace-pre-line ${
                    !showFullDescription ? 'line-clamp-4' : ''
                  }`}
                >
                  {space.description}
                </p>
                {space.description && space.description.length > 200 && (
                  <button
                    type="button"
                    onClick={() => setShowFullDescription(!showFullDescription)}
                    className="mt-2 text-sm font-semibold text-foreground underline hover:no-underline flex items-center gap-1 cursor-pointer"
                  >
                    {showFullDescription
                      ? t('common.showLess') || 'Show less'
                      : t('common.showMore') || 'Show more'}
                    <ChevronRight
                      className={`h-4 w-4 transition-transform ${showFullDescription ? 'rotate-90' : ''}`}
                    />
                  </button>
                )}
              </div>
            </div>

            {/* Professional Amenities */}
            <div className="pb-8 border-b space-y-6">
              {/* Features */}
              {space.features && space.features.length > 0 && (
                <div>
                  <h3 className="text-xl font-semibold text-foreground mb-4">
                    {t('spaceDetail.features')}
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {space.features.map((feature) => (
                      <Badge
                        key={feature}
                        variant="secondary"
                        className="px-3 py-1.5 text-sm font-normal"
                      >
                        {feature}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              {/* Amenities */}
              <div>
                <h3 className="text-xl font-semibold text-foreground mb-4">
                  {t('spaceDetail.professionalAmenities') || 'Professional Amenities'}
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-4">
                  {(showAllAmenities ? space.amenities : space.amenities.slice(0, 6)).map(
                    (amenity) => (
                      <div key={amenity} className="flex items-center gap-3">
                        <AmenityBadge amenity={amenity} variant="with-text" />
                      </div>
                    )
                  )}
                </div>
                {space.amenities.length > 6 && !showAllAmenities && (
                  <Button
                    variant="outline"
                    className="mt-6 px-6"
                    onClick={() => setShowAllAmenities(true)}
                  >
                    {t('spaceDetail.showAllAmenities', { count: space.amenities.length }) ||
                      `Show all ${space.amenities.length} amenities`}
                  </Button>
                )}
              </div>
            </div>

            {/* Where you'll be - Map (moved to left column) */}
            {!!(space.latitude && space.longitude) && (
              <div className="pb-8 border-b">
                <h3 className="text-xl font-semibold text-foreground mb-2">
                  {t('spaceDetail.whereYoullBe')}
                </h3>
                <p className="text-muted-foreground mb-4">
                  <a
                    href={generateGoogleMapsLink(space.latitude, space.longitude)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:underline"
                  >
                    {space.address}, {space.city}
                  </a>
                </p>
                {isMapboxConfigured() ? (
                  <div className="h-[320px] w-full rounded-xl overflow-hidden border">
                    <MapboxProvider>
                      <SpaceLocationMap
                        latitude={space.latitude}
                        longitude={space.longitude}
                        zoom={15}
                      />
                    </MapboxProvider>
                  </div>
                ) : (
                  <div className="h-[320px] w-full rounded-xl overflow-hidden border bg-muted flex items-center justify-center">
                    <div className="text-center p-8">
                      <MapPin className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
                      <h3 className="text-lg font-semibold mb-2">
                        {t('spaceDetail.mapNotAvailable')}
                      </h3>
                      <p className="text-muted-foreground">{t('spaceDetail.mapNotConfigured')}</p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Availability Calendar */}
            <div className="pb-8 border-b">
              <h3 className="text-xl font-semibold text-foreground mb-4">
                {t('spaceDetail.availability')}
              </h3>
              <AvailabilityCalendar
                bookings={spaceBookings || []}
                mode="single"
                showLegend={true}
                className="w-full"
              />
            </div>

            {/* Policies */}
            {space.policies && (
              <div className="pb-8">
                <h3 className="text-xl font-semibold text-foreground mb-4">
                  {t('spaceDetail.bookingPolicies')}
                </h3>
                <p className="text-muted-foreground leading-relaxed">{space.policies}</p>
              </div>
            )}
          </div>

          {/* Right Column - Booking Card (Sticky) */}
          <div className="lg:col-span-1">
            <div className="sticky top-24">
              <Card className="border shadow-lg rounded-xl">
                <CardContent className="p-6 space-y-5">
                  {/* Price Header */}
                  <div className="flex items-baseline justify-between">
                    <div>
                      <span className="text-2xl font-semibold text-foreground">
                        {formatCurrency(space.price_per_hour, currency)}
                      </span>
                      <span className="text-base text-muted-foreground ml-1">
                        / {t('common.perHour')}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 text-sm">
                      <Star className="h-4 w-4 fill-current text-yellow-500" />
                      <span className="font-semibold">{space.rating}</span>
                      <span className="text-muted-foreground">({space.total_reviews})</span>
                    </div>
                  </div>

                  {/* Booking Type Tabs */}
                  <div className="grid grid-cols-3 gap-1 p-1 bg-muted/50 rounded-lg">
                    {(['hourly', 'daily', 'weekly'] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setBookingTab(tab)}
                        className={`py-2 px-3 text-sm font-medium rounded-md transition-all capitalize ${
                          bookingTab === tab
                            ? 'bg-white shadow-sm text-foreground'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {t(`spaceDetail.${tab}`) || tab.charAt(0).toUpperCase() + tab.slice(1)}
                      </button>
                    ))}
                  </div>

                  {/* Date & Time Selection - Compact */}
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-3">
                      <div>
                        <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1.5 block">
                          {t('spaceDetail.date') || 'Date'}
                        </Label>
                        <Input
                          type="date"
                          value={selectedDate ? format(selectedDate, 'yyyy-MM-dd') : ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSelectedDate(val ? new Date(val + 'T12:00:00') : undefined);
                          }}
                          min={format(new Date(), 'yyyy-MM-dd')}
                          className="h-11 px-3"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1.5 block">
                          {t('spaceDetail.startTime') || 'Start Time'}
                        </Label>
                        {availabilityLoading ? (
                          <div className="h-11 rounded-md border flex items-center px-3">
                            <span className="text-xs text-muted-foreground">
                              {t('spaceDetail.loadingAvailability')}
                            </span>
                          </div>
                        ) : availableStartSlots.length === 0 ? (
                          <div className="h-11 rounded-md border border-dashed flex items-center px-3">
                            <span className="text-xs text-muted-foreground">—</span>
                          </div>
                        ) : (
                          <Select
                            value={selectedSlot || undefined}
                            onValueChange={(value) => handleTimeSlotChange(value)}
                          >
                            <SelectTrigger className="h-11 px-3 text-left">
                              <SelectValue placeholder="—" />
                            </SelectTrigger>
                            <SelectContent>
                              {availableStartSlots.map((slot) => {
                                const slotDateTime = selectedDate
                                  ? parse(slot, 'HH:mm', selectedDate)
                                  : parse(slot, 'HH:mm', new Date());
                                return (
                                  <SelectItem key={slot} value={slot}>
                                    {format(slotDateTime, 'h:mm a')}
                                  </SelectItem>
                                );
                              })}
                            </SelectContent>
                          </Select>
                        )}
                      </div>
                      <div>
                        <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1.5 block">
                          {t('spaceDetail.endTime') || 'End Time'}
                        </Label>
                        <div className="h-11 rounded-md border bg-muted/30 flex items-center px-3">
                          <span className="text-sm">
                            {endTime ? format(parse(endTime, 'HH:mm', new Date()), 'h:mm a') : '—'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Book Now Button */}
                  <Button
                    className="w-full h-12 bg-primary hover:bg-[#3B82F6] text-white font-semibold shadow-md hover:shadow-lg transition-all rounded-lg"
                    onClick={handleBooking}
                    disabled={
                      !selectedDate ||
                      !startTime ||
                      !endTime ||
                      computedTotalHours <= 0 ||
                      createBooking.isPending ||
                      isCreatingPayment
                    }
                  >
                    {(() => {
                      if (createBooking.isPending) return t('spaceDetail.creatingBooking');
                      if (isCreatingPayment) return t('spaceDetail.redirectingPayment');
                      return t('spaceDetail.bookNow') || 'Book Now';
                    })()}
                  </Button>

                  <p className="text-center text-xs text-muted-foreground">
                    {t('spaceDetail.youWontBeChargedYet') || "You won't be charged yet"}
                  </p>

                  {/* Price Breakdown */}
                  {selectedDate && computedTotalHours > 0 && (
                    <div className="space-y-3 pt-2">
                      <Separator />
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground underline">
                          {formatCurrency(space.price_per_hour, currency)} × {computedTotalHours}{' '}
                          {t('common.hours')}
                        </span>
                        <span className="font-medium">{formatCurrency(subtotal, currency)}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground underline">
                          {t('spaceDetail.serviceFee')}
                        </span>
                        <span className="font-medium">{formatCurrency(serviceFee, currency)}</span>
                      </div>
                      <Separator />
                      <div className="flex justify-between font-semibold text-base">
                        <span>{t('spaceDetail.total')}</span>
                        <span>{formatCurrency(totalDue, currency)}</span>
                      </div>
                    </div>
                  )}

                  <p className="text-center text-xs text-muted-foreground flex items-center justify-center gap-1">
                    🔒 {t('spaceDetail.securePayment')}
                  </p>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>

        {/* Reviews Section - Full Width */}
        <div className="mt-12 pt-12 border-t">
          <div className="flex items-center gap-2 mb-6">
            <Star className="h-6 w-6 fill-current text-yellow-500" />
            <h3 className="text-2xl font-semibold text-foreground">
              {space.rating} · {space.total_reviews} reviews
            </h3>
          </div>
          <ReviewsSection spaceId={space.id} />
        </div>

        {/* Related Spaces Section - Full Width */}
        <RelatedSpaces currentSpace={space} excludeSpaceId={space.id} />
      </div>

      <Footer />
    </div>
  );
};

export default SpaceDetail;
