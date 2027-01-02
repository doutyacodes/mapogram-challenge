"use client"
import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useMediaQuery } from 'react-responsive';
import { MapContainer, TileLayer, Marker, Popup, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import 'leaflet.markercluster';
import { 
    Loader2,
    MapPin,
    Search,
    ChevronLeft, 
    ChevronRight, 
    X,
    Briefcase,
    FileText,
    AlertTriangle,
    Target,
    Utensils,
    Activity,
    Calendar,
    Star,
    Clock,
    Fish,
    Trophy,
    Bike,
    Waves,
    Music,
    Palette,
    Cpu,
    ShoppingBag,
    ArrowLeft,
    UserPlus,
    Heart,
    MessageCircle,
    CheckCircle,
    Users,
    UsersRound,
    Share2,
    Navigation2,
    QrCode,
    Award
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
// applyGoogleMapsControlStyle removed — using Leaflet
import PostRegistrationModal from "@/components/map/posts/PostRegistrationModal";
import StateCategoryContent from "./StateCategoryContent";
import toast from "react-hot-toast";
import QrScanner from "@/components/shared/QrScanner";
import { geojsonBounds, haversineMeters } from "@/utils/map/geometry";
import { useUserRole } from "@/app/hooks/useUserRole";
import { createClusterRenderer } from "@/utils/map/createClusterRenderer";
import MapCard from "@/components/map/MapCard";
import InfrastructureMapCard from "@/components/map/InfrastructureMapCard"; // Renamed from CentersMapcard
import { handleClusterClick } from "@/utils/map/handleClusterClick";
import MapTypeControls from "@/components/map/controls/MapTypeControls";
import ZoomControls from "@/components/map/controls/ZoomControls";
import MobileFilterDropdown from "@/components/map/controls/MobileFilterDropdown";
import PostFilterPanel from "@/components/map/controls/PostFilterPanel";
import ResetMapButton from "@/components/map/controls/ResetMapButton";
import { BASE_IMG_URL, center, containerStyle, DEFAULT_ZOOM, USER_LOCATION_ZOOM } from "@/lib/map/constants";
import { createPostCategoryMarkerIcon, groupPostsByLocation, groupRegistrationsByLocation } from '@/utils/map/markerUtils';
import FilterButton from "@/components/map/filters/FilterButton";
import FilterModal from "@/components/map/filters/FilterModal";
import LayerQuickActions from "@/components/map/controls/LayerQuickActions";
import RequirementModal from "@/components/community/UserRequirements/RequirementModal";
import CommunityPostCreation from "@/components/community/CommunityPostCreation";
import CommunityQuickActions from "@/components/map/controls/CommunityQuickActions";
import CreateInfrastructurePostModal from "@/components/Navbar/CreateInfrastructurePostModal"; // Renamed from CreateCenterPostModal

// Challenge pages (state tourism, tourism, company, brand, celebrity) come from the
// database via /api/challenge-pages/*; the community list marks them with this source.
const CHALLENGE_PAGE_SOURCE = 'challenge_page';

// Colour and icon of each map category (cards, detail panel, accepted chips)
const CATEGORY_STYLE = {
  Challenges: { badge: 'bg-orange-500', chip: 'bg-orange-600/90', Icon: Target },
  Places: { badge: 'bg-green-500', chip: 'bg-green-600/90', Icon: MapPin },
  Food: { badge: 'bg-red-500', chip: 'bg-red-600/90', Icon: Utensils },
  Activity: { badge: 'bg-cyan-500', chip: 'bg-cyan-600/90', Icon: Activity },
  Events: { badge: 'bg-violet-500', chip: 'bg-violet-600/90', Icon: Calendar },
};
const DEFAULT_CATEGORY_STYLE = { badge: 'bg-blue-500', chip: 'bg-blue-600/90', Icon: Star };
const categoryStyle = (category) => CATEGORY_STYLE[category] || DEFAULT_CATEGORY_STYLE;
const CategoryIcon = ({ category, size }) => React.createElement(categoryStyle(category).Icon, { size });

// Items the user hid on a page, remembered in this browser only
const hiddenItemsKey = (pageId) => `challengePageHidden:${pageId}`;
const loadHiddenItems = (pageId) => {
  try {
    return new Set(JSON.parse(localStorage.getItem(hiddenItemsKey(pageId)) || '[]'));
  } catch {
    return new Set();
  }
};
const saveHiddenItems = (pageId, ids) => {
  try {
    localStorage.setItem(hiddenItemsKey(pageId), JSON.stringify([...ids]));
  } catch {
    /* storage unavailable: hiding still works for this visit */
  }
};

const timeAgo = (value) => {
  const then = new Date(value).getTime();
  if (!Number.isFinite(then)) return '';
  const minutes = Math.round((Date.now() - then) / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 30) return `${days} days ago`;
  return new Date(then).toLocaleDateString();
};

const nameInitials = (name) =>
  (name || '?').split(/\s+/).filter(Boolean).map(w => w[0]).join('').toUpperCase().slice(0, 2) || '?';

const formatDistance = (meters) =>
  meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(meters < 10000 ? 1 : 0)} km`;

// Real location of an item, falling back to where its marker is drawn
const itemLatLng = (item) => {
  const lat = item?.latitude ?? item?.lat;
  const lng = item?.longitude ?? item?.lng;
  return lat == null || lng == null ? null : { lat: Number(lat), lng: Number(lng) };
};

const Avatar = ({ src, name, className }) =>
  src ? (
    <img src={src} className={`${className} rounded-full border-2 border-white shadow-sm object-cover`} alt="" />
  ) : (
    <div className={`${className} rounded-full border-2 border-white shadow-sm bg-blue-100 text-blue-700 font-black text-xs flex items-center justify-center`}>
      {nameInitials(name)}
    </div>
  );

const MapInstanceBridge = ({ onReady }) => {
  const map = useMap();

  useEffect(() => {
    const cleanup = onReady(map);
    return () => {
      if (typeof cleanup === "function") cleanup();
    };
  }, [map, onReady]);

  return null;
};

// Approval Pending Overlay Component
const ApprovalPendingOverlay = ({ communityName, isMobile }) => {
  return (
    <div className="absolute inset-0 bg-white/80 backdrop-blur-sm flex items-center justify-center z-40">
      <div className={`bg-white rounded-lg shadow-2xl border border-gray-200 text-center ${
        isMobile ? 'mx-4 p-6 max-w-sm' : 'mx-4 p-8 max-w-md'
      }`}>
        <div className={isMobile ? 'mb-4' : 'mb-6'}>
          <div className={`mx-auto mb-3 bg-yellow-100 rounded-full flex items-center justify-center ${
            isMobile ? 'w-12 h-12' : 'w-16 h-16'
          }`}>
            <svg className={`text-yellow-600 ${isMobile ? 'w-6 h-6' : 'w-8 h-8'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <h3 className={`font-semibold text-gray-900 mb-2 ${isMobile ? 'text-lg' : 'text-xl'}`}>
            Waiting for Approval
          </h3>
          <p className={`text-gray-600 mb-2 ${isMobile ? 'text-sm' : 'text-base'}`}>
            Your request to join <strong>{communityName}</strong> is pending admin approval.
          </p>
          <p className={`text-gray-500 ${isMobile ? 'text-xs' : 'text-sm'}`}>
            You&apos;ll get access as soon as the admin approves your request.
          </p>
        </div>
        <div className={`text-center ${isMobile ? 'text-xs' : 'text-sm'} text-gray-400`}>
          Switch to another community using the top bar
        </div>
      </div>
    </div>
  );
};

// Infrastructure Access Overlay Component
const InfrastructureAccessOverlay = ({ infrastructureName, accessStatus, isMobile, onJoinRequest }) => {
  const getOverlayContent = () => {
    switch (accessStatus) {
      case 'not_joined':
        return {
          title: 'Join This Infrastructure',
          description: `You need to join ${infrastructureName} to view and interact with its content.`,
          buttonText: 'Request to Join',
          icon: '👥',
          bgColor: 'bg-blue-100',
          textColor: 'text-blue-600'
        };
      case 'pending':
        return {
          title: 'Waiting for Approval',
          description: `Your request to join ${infrastructureName} is pending admin approval.`,
          buttonText: 'Request Pending',
          icon: '⏳',
          bgColor: 'bg-yellow-100',
          textColor: 'text-yellow-600'
        };
      case 'no_access':
      default:
        return {
          title: 'Access Restricted',
          description: `You don't have access to view ${infrastructureName}'s content.`,
          buttonText: 'Request Access',
          icon: '🔒',
          bgColor: 'bg-gray-100',
          textColor: 'text-gray-600'
        };
    }
  };

  const content = getOverlayContent();

  return (
    <div className="absolute inset-0 bg-white/80 backdrop-blur-sm flex items-center justify-center z-40">
      <div className={`bg-white rounded-2xl shadow-2xl border border-gray-200 text-center ${
        isMobile ? 'mx-4 p-6 max-w-sm' : 'mx-4 p-8 max-w-md'
      }`}>
        <div className={isMobile ? 'mb-4' : 'mb-6'}>
          <div className={`mx-auto mb-3 ${content.bgColor} rounded-full flex items-center justify-center ${
            isMobile ? 'w-12 h-12' : 'w-16 h-16'
          }`}>
            <span className={`text-2xl ${isMobile ? 'text-xl' : 'text-2xl'}`}>
              {content.icon}
            </span>
          </div>
          <h3 className={`font-semibold text-gray-900 mb-2 ${isMobile ? 'text-lg' : 'text-xl'}`}>
            {content.title}
          </h3>
          <p className={`text-gray-600 mb-4 ${isMobile ? 'text-sm' : 'text-base'}`}>
            {content.description}
          </p>
        </div>
        
        {accessStatus === 'not_joined' && (
          <button
            onClick={onJoinRequest}
            className={`w-full ${content.bgColor} ${content.textColor} font-medium rounded-lg py-3 px-4 hover:opacity-90 transition duration-200 ease-in-out ${
              isMobile ? 'text-sm' : 'text-base'
            }`}
          >
            {content.buttonText}
          </button>
        )}
        
        {accessStatus === 'pending' && (
          <button
            disabled
            className={`w-full ${content.bgColor} ${content.textColor} font-medium rounded-lg py-3 px-4 opacity-70 cursor-not-allowed ${
              isMobile ? 'text-sm' : 'text-base'
            }`}
          >
            {content.buttonText}
          </button>
        )}
      </div>
    </div>
  );
};

const InfrastructureRolesBar = ({ 
  infrastructureRoles = [], 
  selectedRole, 
  onRoleChange, 
  isLoading 
}) => {
  const scrollContainerRef = useRef(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filteredRoles, setFilteredRoles] = useState(infrastructureRoles);

  // Check scroll position
  const checkScroll = () => {
    if (scrollContainerRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = scrollContainerRef.current;
      setCanScrollLeft(scrollLeft > 0);
      setCanScrollRight(scrollLeft < scrollWidth - clientWidth - 10);
    }
  };

  useEffect(() => {
    checkScroll();
    window.addEventListener('resize', checkScroll);
    return () => window.removeEventListener('resize', checkScroll);
  }, []);

  useEffect(() => {
    checkScroll();
  }, [infrastructureRoles]);

  // Filter roles based on search
  useEffect(() => {
    if (searchQuery.trim() === '') {
      setFilteredRoles(infrastructureRoles);
    } else {
      setFilteredRoles(
        infrastructureRoles.filter(role =>
          role.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          (role.description && role.description.toLowerCase().includes(searchQuery.toLowerCase()))
        )
      );
    }
  }, [searchQuery, infrastructureRoles]);

  const scroll = (direction) => {
    if (scrollContainerRef.current) {
      const scrollAmount = 150;
      scrollContainerRef.current.scrollBy({
        left: direction === 'left' ? -scrollAmount : scrollAmount,
        behavior: 'smooth',
      });
      setTimeout(checkScroll, 300);
    }
  };

  const handleRoleClick = (roleId) => {
    onRoleChange(roleId);
    setSearchOpen(false);
    setSearchQuery('');
  };

  return (
    <div className="fixed bottom-0 left-0 right-0 flex justify-center pb-2 md:pb-4 z-10">
      <div className="bg-white rounded-3xl shadow-xl w-full max-w-4xl border border-gray-200 backdrop-blur-sm bg-opacity-95">
        <div className="flex items-center gap-2 px-3 sm:px-4 py-2.5 sm:py-3">
          {/* Left Scroll Button */}
          {canScrollLeft && (
            <button
              onClick={() => scroll('left')}
              className="flex-shrink-0 p-1.5 hover:bg-gray-100 rounded-full transition-all duration-200 hover:scale-110"
              aria-label="Scroll left"
            >
              <ChevronLeft size={20} className="text-gray-700" />
            </button>
          )}

          {/* Roles Scroll Container */}
          <div
            ref={scrollContainerRef}
            onScroll={checkScroll}
            className="flex-1 overflow-x-auto scrollbar-hide flex gap-2"
          >
            {filteredRoles.length > 0 ? (
              filteredRoles.map((role) => (
                <button
                  key={role.id}
                  onClick={() => handleRoleClick(role.id)}
                  disabled={isLoading}
                  className={`flex-shrink-0 px-4 sm:px-5 py-2 sm:py-2.5 rounded-full text-sm font-medium transition-all duration-200 whitespace-nowrap ${
                    selectedRole === role.id
                      ? 'bg-gradient-to-r from-blue-600 to-blue-700 text-white shadow-lg shadow-blue-200 scale-105'
                      : 'bg-gray-50 text-gray-700 hover:bg-gray-100 hover:shadow-md border border-gray-200'
                  } disabled:opacity-60 disabled:cursor-not-allowed`}
                >
                  {role.name}
                </button>
              ))
            ) : (
              <div className="text-sm text-gray-500 py-2 px-4">
                No roles found
              </div>
            )}
          </div>

          {/* Right Scroll Button */}
          {canScrollRight && (
            <button
              onClick={() => scroll('right')}
              className="flex-shrink-0 p-1.5 hover:bg-gray-100 rounded-full transition-all duration-200 hover:scale-110"
              aria-label="Scroll right"
            >
              <ChevronRight size={20} className="text-gray-700" />
            </button>
          )}

          {/* Search Button */}
          <div className="flex-shrink-0">
            {!searchOpen ? (
              <button
                onClick={() => setSearchOpen(true)}
                className="p-2 hover:bg-gray-100 rounded-full transition-all duration-200 hover:scale-110"
                aria-label="Search roles"
              >
                <Search size={20} className="text-gray-700" />
              </button>
            ) : (
              <div className="relative">
                <input
                  type="text"
                  placeholder="Search roles..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  autoFocus
                  className="w-36 sm:w-44 px-3 py-2 text-sm border border-gray-300 rounded-full focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
                <button
                  onClick={() => {
                    setSearchOpen(false);
                    setSearchQuery('');
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 hover:bg-gray-100 rounded-full transition-colors"
                >
                  <X size={16} className="text-gray-500" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Custom scrollbar hide CSS */}
      <style jsx>{`
        .scrollbar-hide {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }
        .scrollbar-hide::-webkit-scrollbar {
          display: none;
        }
      `}</style>
    </div>
  );
};

export default function CommunityView({ 
  infrastructureId, 
  isOwner,
  selectedDistrict,
  setSelectedDistrict,
  onTourismUpdate
}) {
  // State management
  const [postsItems, setPostsItems] = useState([]);
  const [activeQuickFilter, setActiveQuickFilter] = useState('all');
  const [groupedPosts, setGroupedPosts] = useState({});
  const [selectedLocation, setSelectedLocation] = useState(null);
  const [currentPostIndex, setCurrentPostIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [mapRef, setMapRef] = useState(null);
  const router = useRouter();

  const [communities, setCommunities] = useState([]);
  const [selectedCommunity, setSelectedCommunity] = useState(null);
  const [communitiesLoading, setCommunitiesLoading] = useState(true);

  // Challenge page data (all from the database)
  const isChallengePage = selectedCommunity?.source === CHALLENGE_PAGE_SOURCE;
  const challengePageId = isChallengePage ? selectedCommunity.id : null;
  const [challengePage, setChallengePage] = useState(null); // { id, name, kind, kindLabel, tagline, logo }
  const [districtItems, setDistrictItems] = useState({}); // { [districtId]: { Challenges: [...], ... } }
  const [itemsLoading, setItemsLoading] = useState(false);
  const [completedItemIds, setCompletedItemIds] = useState(() => new Set());
  const [totalPoints, setTotalPoints] = useState(0);
  const [progressSignedIn, setProgressSignedIn] = useState(false);
  const [detailActivity, setDetailActivity] = useState(null); // { people, leaderboard }; null while loading
  const [userPosition, setUserPosition] = useState(null);
  const [earnedPoints, setEarnedPoints] = useState(0);
  const [qrError, setQrError] = useState(null);

  // Tell the top bar which community is shown (it can't rely on the URL: we update
  // it with history.replaceState, which other components don't observe).
  useEffect(() => {
    if (onTourismUpdate && selectedCommunity) {
      const isPage = selectedCommunity.source === CHALLENGE_PAGE_SOURCE;
      const page = isPage && challengePage?.id === selectedCommunity.id ? challengePage : null;
      onTourismUpdate({
        communityId: selectedCommunity.id,
        isStatic: isPage,
        stateName: page?.name || selectedCommunity.name,
        kindLabel: page?.kindLabel || selectedCommunity.kind_label || null,
        logo: page?.logo || (isPage ? selectedCommunity.image_url : null) || null,
        totalPoints: isPage ? totalPoints : 0
      });
    }
  }, [selectedCommunity, challengePage, totalPoints, onTourismUpdate]);

  const [showApprovalOverlay, setShowApprovalOverlay] = useState(false);

  const [showRequirementModal, setShowRequirementModal] = useState(false);
  const [requirementData, setRequirementData] = useState(null);
  const [showModal, setShowModal] = useState(false);
  
  const [postCategories, setPostCategories] = useState([]);
  const [communityRole, setCommunityRole] = useState(null);

  const [showFiltersDropdown, setShowFiltersDropdown] = useState(false);

  // Static State Community functionality
  const [selectedStateCategory, setSelectedStateCategory] = useState(null); // 'Challenges', 'Places', 'Food'
  const [isDistrictFilterOpen, setIsDistrictFilterOpen] = useState(false);
  const [districtSearchQuery, setDistrictSearchQuery] = useState("");
  const [isDiscoveryMenuOpen, setIsDiscoveryMenuOpen] = useState(false);
  const [activeCardTab, setActiveCardTab] = useState('Rules');
  const [selectedSubCategory, setSelectedSubCategory] = useState(null);
  const [activeDiscoveryCategory, setActiveDiscoveryCategory] = useState(null);

  const [countryCenter, setCountryCenter] = useState(center);

  const [showUserProfile, setShowUserProfile] = useState(false);
  const [postLikes, setPostLikes] = useState({});
  const [postLikeCounts, setPostLikeCounts] = useState({});

  const [selectedCategories, setSelectedCategories] = useState([]);

  // Infrastructure specific state
  const [contextMenu, setContextMenu] = useState(null);
  const [isIssueModalOpen, setIsIssueModalOpen] = useState(false);
  const [clickedLocation, setClickedLocation] = useState(null);

  const [isCreatePostModalOpen, setIsCreatePostModalOpen] = useState(false);
  const [isCreateEventModalOpen, setIsCreateEventModalOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [selectedPostType, setSelectedPostType] = useState('');

  const [infrastructureRoles, setInfrastructureRoles] = useState([]);
  const [selectedRole, setSelectedRole] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const [currentRoleName, setCurrentRoleName] = useState('');
  
  const [geofenceData, setGeofenceData] = useState(null);
  const [minZoomLevel, setMinZoomLevel] = useState(DEFAULT_ZOOM);

  const [showAccessOverlay, setShowAccessOverlay] = useState(false);
  const [accessStatus, setAccessStatus] = useState(null);

  // Refs
  const userLocationRef = useRef(null);
  const isInitialLoadRef = useRef(true);
  const userHasInteractedRef = useRef(false);
  const markersRef = useRef([]);
  const clusterRef = useRef(null);
  const existingMarkersRef = useRef(new Map());
  const prevSelectedLocationRef = useRef(null);
  const geofenceSetupCompleteRef = useRef(false);
  const viewTimerRef = useRef(null);

  const [showRegistrationModal, setShowRegistrationModal] = useState(false);
  const [groupedRegistrations, setGroupedRegistrations] = useState({});
  const [showRegistrationDetails, setShowRegistrationDetails] = useState(false);
  const [currentRegistrationIndex, setCurrentRegistrationIndex] = useState(0);

  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [currentFilters, setCurrentFilters] = useState({});
  const [activeFiltersCount, setActiveFiltersCount] = useState(0);

  const [layerType, setLayerType] = useState(null);

  // Advanced Map Interaction Redesign States
  const [acceptedItems, setAcceptedItems] = useState([]);
  const [deniedItemIds, setDeniedItemIds] = useState(new Set());
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [detailItem, setDetailItem] = useState(null);
  const [isQRModalOpen, setIsQRModalOpen] = useState(false);
  const [qrScanning, setQrScanning] = useState(false); // camera open
  const [qrChecking, setQrChecking] = useState(false); // scanned code is being checked
  const [qrSuccess, setQrSuccess] = useState(false);

  const { user, canCreatePost } = useUserRole();

  const searchParams = useSearchParams();
  const communityIdFromUrl = searchParams.get('communityId') || searchParams.get('community');
  
  // Determine community type
  const isInfrastructureCommunity = selectedCommunity?.community_type_name === 'Infrastructure';
  const isDistrictCommunity = selectedCommunity?.community_type_name === 'District';
  const isRegularCommunity = !isInfrastructureCommunity && !isDistrictCommunity;

  const getCategoryByName = (categoryName) => {
    return postCategories.find(cat => cat.name === categoryName) || { name: 'Default', shape: 'pin', icon_name: 'MapPin', color: '#6b7280', class_name: '' };
  };

  // Determine map center based on community type
  const mapCenter = countryCenter;
  const mapZoom = DEFAULT_ZOOM;

  const isMobile = useMediaQuery({ maxWidth: 640 });

  const buttonStyle = {
    minWidth: isMobile ? '60px' : '100px',
    height: isMobile ? '28px' : '38px',
    fontSize: isMobile ? '12px' : '14px'
  };

  const [readPostIds, setReadPostIds] = useState(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('readPostIds');
      return stored ? JSON.parse(stored) : [];
    }
    return [];
  });

  // State for static category markers
  const [categoryMarkers, setCategoryMarkers] = useState([]);
  const [activeCategoryMarker, setActiveCategoryMarker] = useState(null);
  const [expandedCategory, setExpandedCategory] = useState(null);

  // ── Challenge page: header data + district outlines (once per page) ──
  useEffect(() => {
    setChallengePage(null);
    setDistrictItems({});
    if (!challengePageId) return;
    let cancelled = false;
    setGeofenceData(null);
    (async () => {
      try {
        const res = await fetch(`/api/challenge-pages/${challengePageId}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (cancelled) return;
        setChallengePage(data.page);
        setGeofenceData(data.geofence);
      } catch (err) {
        if (!cancelled) {
          console.error('Error loading challenge page:', err);
          setError('Failed to load this page');
        }
      }
    })();
    return () => { cancelled = true; };
  }, [challengePageId]);

  // ── Challenge page: the user's accepted / completed items and points ──
  const loadProgress = useCallback(async (pageId) => {
    try {
      const res = await fetch(`/api/challenge-pages/${pageId}/progress`);
      if (!res.ok) return;
      const data = await res.json();
      setProgressSignedIn(Boolean(data.signedIn));
      setTotalPoints(data.totalPoints || 0);
      setCompletedItemIds(new Set(data.completedIds || []));
      setAcceptedItems(data.accepted || []);
    } catch (err) {
      console.error('Error loading challenge progress:', err);
    }
  }, []);

  useEffect(() => {
    setAcceptedItems([]);
    setCompletedItemIds(new Set());
    setTotalPoints(0);
    setProgressSignedIn(false);
    setDeniedItemIds(challengePageId ? loadHiddenItems(challengePageId) : new Set());
    if (challengePageId) loadProgress(challengePageId);
  }, [challengePageId, loadProgress]);

  // ── Challenge page: items of the selected district (fetched once per district) ──
  const selectedDistrictId = useMemo(() => {
    if (!isChallengePage || !selectedDistrict || geofenceData?.type !== 'FeatureCollection') return null;
    const wanted = selectedDistrict.toLowerCase();
    const feature = geofenceData.features.find(f => (f.properties?.name || '').toLowerCase() === wanted);
    return feature?.properties?.district_id ?? null;
  }, [isChallengePage, selectedDistrict, geofenceData]);

  useEffect(() => {
    if (!challengePageId || !selectedDistrictId || districtItems[selectedDistrictId]) return;
    let cancelled = false;
    setItemsLoading(true);
    fetch(`/api/challenge-pages/${challengePageId}/items?district_id=${selectedDistrictId}`)
      .then(res => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then(data => {
        if (!cancelled) setDistrictItems(prev => ({ ...prev, [selectedDistrictId]: data.items || {} }));
      })
      .catch(err => {
        if (!cancelled) console.error('Error loading district items:', err);
      })
      .finally(() => {
        if (!cancelled) setItemsLoading(false);
      });
    return () => { cancelled = true; setItemsLoading(false); };
  }, [challengePageId, selectedDistrictId, districtItems]);

  // ── Detail panel: People + Leaderboard, and the user's distance to the item ──
  const detailItemId = isDetailModalOpen ? detailItem?.id : null;
  const loadActivity = useCallback(async (challengeId) => {
    try {
      const res = await fetch(`/api/challenges/${challengeId}/activity`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setDetailActivity(await res.json());
    } catch (err) {
      console.error('Error loading challenge activity:', err);
      setDetailActivity({ people: [], leaderboard: [] });
    }
  }, []);

  useEffect(() => {
    setDetailActivity(null);
    if (detailItemId) loadActivity(detailItemId);
  }, [detailItemId, loadActivity]);

  // Completing a challenge needs the user to be at the place, so follow their position
  useEffect(() => {
    if (!isChallengePage || !navigator.geolocation) return;
    const watchId = navigator.geolocation.watchPosition(
      pos => setUserPosition({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      err => {
        console.warn('Location not available:', err.message);
        if (err.code === err.PERMISSION_DENIED) setUserPosition(null);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [isChallengePage]);

  const isNear = useCallback((item) => {
    const target = itemLatLng(item);
    if (!userPosition || !target) return false;
    return haversineMeters(userPosition.lat, userPosition.lng, target.lat, target.lng) <= (item.radius_meters || 20);
  }, [userPosition]);
  const detailItemNear = detailItem ? isNear(detailItem) : false;

  // Coming within range of a challenge in the open district shows it, once
  const announcedItemIds = useRef(new Set());
  useEffect(() => {
    if (!userPosition || !selectedDistrictId || isDetailModalOpen || isQRModalOpen) return;
    const item = Object.values(districtItems[selectedDistrictId] || {}).flat().find(i =>
      !announcedItemIds.current.has(i.id) && !completedItemIds.has(i.id) && !deniedItemIds.has(i.id)
      && !acceptedItems.some(a => a.id === i.id) && isNear(i)
    );
    if (!item) return;
    announcedItemIds.current.add(item.id);
    setDetailItem(item);
    setActiveCardTab('Rules');
    setIsDetailModalOpen(true);
    toast.success(`You are within range of ${item.title}!`);
  }, [userPosition, selectedDistrictId, districtItems, isNear, acceptedItems, completedItemIds, deniedItemIds, isDetailModalOpen, isQRModalOpen]);

  const detailDistance = useMemo(() => {
    const target = itemLatLng(detailItem);
    if (!userPosition || !target) return null;
    return formatDistance(haversineMeters(userPosition.lat, userPosition.lng, target.lat, target.lng));
  }, [userPosition, detailItem]);

  // Save accept / complete for signed-in users; returns the API result or null
  const saveProgress = useCallback(async (item, status, proof = {}) => {
    if (!progressSignedIn) return null;
    const res = await fetch('/api/challenges/user', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ challenge_id: item.id, status, ...proof }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || `HTTP ${res.status}`);
    return data;
  }, [progressSignedIn]);

  const handleAcceptItem = useCallback((item) => {
    setAcceptedItems(prev => [...prev.filter(i => i.id !== item.id), item]);
    setIsDetailModalOpen(false);
    saveProgress(item, 'accepted').catch(err => console.error('Error accepting challenge:', err));
  }, [saveProgress]);

  const handleHideItem = useCallback((item) => {
    setDeniedItemIds(prev => {
      const next = new Set([...prev, item.id]);
      if (challengePageId) saveHiddenItems(challengePageId, next);
      return next;
    });
    setIsDetailModalOpen(false);
  }, [challengePageId]);

  const togglePersonLike = useCallback(async (person) => {
    try {
      const res = await fetch(`/api/challenges/people/${person.id}/like`, { method: 'POST' });
      if (!res.ok) return;
      const { liked, likes } = await res.json();
      setDetailActivity(prev => prev && {
        ...prev,
        people: prev.people.map(p => (p.id === person.id ? { ...p, liked, likes } : p)),
      });
    } catch (err) {
      console.error('Error liking entry:', err);
    }
  }, []);

  // Open the camera to scan the QR code at the place
  const startQrScan = useCallback(() => {
    if (!progressSignedIn) {
      setQrError('Log in to complete challenges and earn points.');
      return;
    }
    setQrError(null);
    setQrScanning(true);
  }, [progressSignedIn]);

  const closeQrModal = useCallback(() => {
    setQrScanning(false);
    setIsQRModalOpen(false);
  }, []);

  const handleQrCameraError = useCallback((message) => {
    setQrScanning(false);
    setQrError(message);
  }, []);

  // The server checks the scanned code, completes the challenge and awards its points
  const handleQrScanned = useCallback(async (qrText) => {
    setQrScanning(false);
    if (!detailItem) return;
    const item = detailItem;
    setQrChecking(true);
    let points = 0;
    try {
      const result = await saveProgress(item, 'completed', {
        qr_code: qrText,
        latitude: userPosition?.lat,
        longitude: userPosition?.lng,
      });
      points = result?.pointsEarned || 0;
    } catch (err) {
      console.error('Error completing challenge:', err);
      setQrError(err.message || 'Could not verify. Please try again.');
      return;
    } finally {
      setQrChecking(false);
    }
    setEarnedPoints(points);
    setQrSuccess(true);
    setTimeout(() => {
      setAcceptedItems(prev => prev.filter(i => i.id !== item.id));
      setCompletedItemIds(prev => new Set([...prev, item.id]));
      setTotalPoints(prev => prev + points);
      setQrSuccess(false);
      setIsQRModalOpen(false);
      setIsDetailModalOpen(false);
    }, 2000);
  }, [detailItem, saveProgress, userPosition]);

  const getMarkerIcon = useCallback((category, isSelected, isGroup = false) => {
    let color = '#f97316'; // orange for challenges
    let path = '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>';
    
    if (category === 'Places') {
      color = '#22c55e'; // green
      path = '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>';
    } else if (category === 'Food') {
      color = '#ef4444'; // red
      path = '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2v0a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>';
    } else if (category === 'Activity') {
      color = '#06b6d4'; // cyan
      path = '<path d="M18 20a6 6 0 0 0-12 0"/><circle cx="12" cy="10" r="4"/><circle cx="12" cy="12" r="10"/><path d="M12 8v4l3 3"/>';
    } else if (category === 'Events') {
      color = '#8b5cf6'; // violet
      path = '<rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>';
    }

    const groupIndicator = isGroup 
      ? `<circle cx="32" cy="8" r="8" fill="#1e40af" stroke="white" stroke-width="2"/><text x="32" y="11" font-family="Arial" font-size="10" font-weight="bold" fill="white" text-anchor="middle">+</text>` 
      : '';

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="${isSelected ? 48 : (isGroup ? 44 : 36)}" height="${isSelected ? 48 : (isGroup ? 44 : 36)}">
      <circle cx="20" cy="20" r="18" fill="${color}" opacity="${isGroup ? '0.4' : '0.2'}"/>
      <circle cx="20" cy="20" r="14" fill="${color}" stroke="white" stroke-width="2"/>
      <svg x="10" y="10" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        ${path}
      </svg>
      ${groupIndicator}
    </svg>`;

    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }, []);

  // Generate markers based on state, district, and category filters
  useEffect(() => {
    setActiveCategoryMarker(null);
    if (isChallengePage && geofenceData?.type === 'FeatureCollection') {
      // Hide all markers if no district is selected
      if (!selectedDistrict) {
        setCategoryMarkers([]);
        return;
      }

      let markers = [];

      geofenceData.features.forEach(feature => {
        const distName = feature.properties.name || feature.properties.district;
        // If a district is selected, skip others
        if (selectedDistrict && distName !== selectedDistrict) return;

        // Bounding-box centre; handles Polygon and MultiPolygon districts
        const bounds = geojsonBounds(feature);
        if (!bounds) return;
        const [[minLat, minLng], [maxLat, maxLng]] = bounds;
        const centerLat = (minLat + maxLat) / 2;
        const centerLng = (minLng + maxLng) / 2;
        
        // Loaded from /api/challenge-pages/:id/items when the district is selected
        const distData = districtItems[feature.properties.district_id] || {};
        
        // Define which categories to show based on district selection
        let categoriesToShow = [];
        if (selectedStateCategory) {
          categoriesToShow = [selectedStateCategory];
        } else if (selectedDistrict) {
          categoriesToShow = ['Challenges', 'Places', 'Food', 'Activity', 'Events'];
        } else {
          categoriesToShow = ['Challenges']; // default to challenges statewide
        }
        
        categoriesToShow.forEach((cat, catIdx) => {
          let items = distData[cat] || [];
          
          if (items.length === 0) return;
          
          // Apply sub-category filter if selected
          if (selectedSubCategory) {
            items = items.filter(item => item.tags?.includes(selectedSubCategory));
            if (items.length === 0) return;
          }
          
          // Determine if we should render a grouped marker or individual items
          if (expandedCategory !== cat) {
            // Render Grouped Marker
            const angle = catIdx * (Math.PI / 2.5);
            // Push group marker slightly outwards based on category index
            const radius = 0.05; 
            
            markers.push({
               id: `group-${cat}`,
               isGroup: true,
               category: cat,
               title: `${cat} (${items.length})`,
               lat: centerLat + radius * Math.cos(angle),
               lng: centerLng + radius * Math.sin(angle),
               itemsCount: items.length
            });
          } else {
            // Render Individual Item Markers
            items.forEach((item, index) => {
              const angle = (index + catIdx * 2.5) * (Math.PI / 2.5);
              // Without a saved location: a ring around the middle of the district
              const radius = 0.02 + ((index % 3) * 0.02); 
              const place = itemLatLng(item);
              
              markers.push({
                ...item,
                category: cat,
                isGroup: false,
                lat: place?.lat ?? centerLat + radius * Math.cos(angle),
                lng: place?.lng ?? centerLng + radius * Math.sin(angle)
              });
            });
          }
        });
      });
      setCategoryMarkers(markers);
    } else {
      setCategoryMarkers([]);
    }
  }, [selectedStateCategory, selectedDistrict, geofenceData, isChallengePage, districtItems, selectedSubCategory, expandedCategory]);

  // Open challenge card: a stable position array, so re-renders don't make react-leaflet's
  // <Popup> close and reopen (its effect depends on the position prop's identity).
  const activeMarkerData = useMemo(
    () => (activeCategoryMarker ? categoryMarkers.find(m => m.id === activeCategoryMarker) || null : null),
    [activeCategoryMarker, categoryMarkers]
  );
  const activePopupLat = activeMarkerData?.lat;
  const activePopupLng = activeMarkerData?.lng;
  const activePopupPosition = useMemo(
    () => (activePopupLat == null ? null : [activePopupLat, activePopupLng]),
    [activePopupLat, activePopupLng]
  );

  // Helper function to check if user can access community posts
  const canAccessCommunityPosts = (community) => {
    if (!community) return false;
    if (community.is_open) return true;
    return community.status === 'approved';
  };

  const markPostAsRead = useCallback((newsId) => {
    setReadPostIds(prev => {
      const updated = [...prev, newsId];
      localStorage.setItem('readPostIds', JSON.stringify(updated));
      return updated;
    });
  }, []);

  const areAllPostAtLocationRead = (locationKey) => {
    const postAtLocation = groupedPosts[locationKey];
    if (!postAtLocation || postAtLocation.length === 0) return false;
    return postAtLocation.every(post => readPostIds.includes(post.id));
  };

  const initializeLikeData = (postData) => {
    const counts = {};
    const likes = {};
    postData.forEach(post => {
      counts[post.id] = post.like_count || 0;
      likes[post.id] = post.is_liked_by_user || false;
    });
    setPostLikeCounts(counts);
    setPostLikes(likes);
  };

  // UNIFIED API CALL - Only using /api/communities/post
  const fetchPostsData = useCallback(async (bounds, communityId, isAutoRefresh = false, filters = {}, quickFilter = 'all', roleId = null) => {
    try {
      if (!communityId) {
        console.log("No community ID provided, skipping fetch");
        return;
      }

      if (!canAccessCommunityPosts(selectedCommunity)) {
        console.log("No access to community posts, skipping fetch");
        return;
      }      

      if (!isAutoRefresh) {
        setIsLoading(true);
        setPostsItems([]);
        setGroupedPosts({});
        setGroupedRegistrations({});
        setError(null);
      }
      
      // ONLY USING UNIFIED COMMUNITIES API
      let url = '/api/communities/post';
      const params = new URLSearchParams();

      if (communityId) {
        params.append('communityId', communityId);
      }

      // Add role parameter for Infrastructure communities
      if (isInfrastructureCommunity && (roleId || selectedRole)) {
        params.append('role', roleId || selectedRole);
      }

      // Add filter parameters for regular communities
      if (!isInfrastructureCommunity) {
        Object.entries(filters).forEach(([key, value]) => {
          if (value !== undefined && value !== null && value !== '') {
            if (Array.isArray(value) && value.length > 0) {
              params.append(key, value.join(','));
            } else if (!Array.isArray(value)) {
              params.append(key, value);
            }
          }
        });

        if (quickFilter && quickFilter !== 'all') {
          params.append('quickFilter', quickFilter);
        }
      }
      
      if (params.toString()) {
        url += `?${params.toString()}`;
      }
      
      console.log("Fetching from unified API:", url); // Debug log
      
      const response = await fetch(url);
      
      if (!response.ok) {
        throw new Error('Failed to fetch posts data');
      }
      
      const data = await response.json();
      setPostsItems(Array.isArray(data.posts) ? [...data.posts] : []);
      setPostCategories(Array.isArray(data.categories) ? [...data.categories] : []);
      initializeLikeData(Array.isArray(data.posts) ? [...data.posts] : []);
      
      // Handle infrastructure specific data
      if (isInfrastructureCommunity) {
        setInfrastructureRoles(data.communityRoles || []);
        setCurrentRoleName(data.currentRole || '');
        setIsAdmin(data.user?.isAdmin || false);
        
        // Check access status for infrastructure
        // if (data.user && !data.user.isAdmin && (!data.currentRole || data.currentRole === 'member')) {
        //   setShowAccessOverlay(true);
        //   setAccessStatus('not_joined');
        // } else {
        //   setShowAccessOverlay(false);
        //   setAccessStatus('approved');
        // }
      } else {
        setCommunityRole(data?.user?.community_role || null);
      }

      const grouped = groupPostsByLocation(Array.isArray(data.posts) ? [...data.posts] : []);
      setGroupedPosts(grouped);

      const groupedRegs = groupRegistrationsByLocation(Array.isArray(data.registrations) ? [...data.registrations] : []);
      setGroupedRegistrations(groupedRegs);
      
      // Clear markers if no posts found for Infrastructure role
      if (isInfrastructureCommunity && data.posts.length === 0) {
        existingMarkersRef.current.forEach(marker => {
          marker.remove();
        });
        existingMarkersRef.current.clear();
        
        if (clusterRef.current) {
          clusterRef.current.clearLayers();
          if (mapRef) mapRef.removeLayer(clusterRef.current);
        }
      }
      
    } catch (err) {
      console.error("Error fetching posts:", err);
      if (!isAutoRefresh) {
        setError("Failed to load posts data");
      }
    } finally {
      if (!isAutoRefresh) {
        setIsLoading(false);
      }
    }
  }, [selectedCommunity, isInfrastructureCommunity, selectedRole]);

  // Unified geofence handling
  // (Challenge pages load their outlines from /api/challenge-pages/:id instead.)
  const fetchCommunityGeofence = useCallback(async (communityId, districtName = null) => {
    try {
      const response = await fetch(`/api/communities/${communityId}/geofence`);
      
      if (!response.ok) {
        setGeofenceData(null);
        return;
      }
      
      const data = await response.json();
      setGeofenceData(data.geofence?.geojson?.geometry || null);
    } catch (err) {
      console.error("Error fetching geofence:", err);
      setGeofenceData(null);
    }
  }, []);

  // Join infrastructure request - USING COMMUNITIES API
  const handleJoinInfrastructure = useCallback(async (communityId) => {
    try {
      // OLD API: /api/centers/join
      // NEW API: /api/communities/join-infrastructure
      const response = await fetch('/api/communities/join-infrastructure', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ communityId }),
      });

      if (!response.ok) {
        throw new Error('Failed to send join request');
      }

      const data = await response.json();
      
      if (data.status === 'pending') {
        setAccessStatus('pending');
      }
      
    } catch (err) {
      console.error("Error joining infrastructure:", err);
    }
  }, []);

  // Handle community change
  const handleCommunityChange = useCallback((community) => {
    setSelectedCommunity(community);
    setShowApprovalOverlay(false);
    setShowAccessOverlay(false);
    
    // Reset static state community filters
    setSelectedDistrict(null);
    setSelectedStateCategory(null);
    
    if (!canAccessCommunityPosts(community)) {
      if (community.community_type_name === 'Infrastructure') {
        setShowAccessOverlay(true);
        // Set access status based on infrastructure community status
        if (community.status === 'pending') {
          setAccessStatus('pending');
        } else {
          setAccessStatus('not_joined');
        }
      } else {
        setShowApprovalOverlay(true);
      }
      return;
    }

    if (community) {
      fetchCommunityGeofence(community.id);
      fetchPostsData(null, community.id);
    }
  }, [fetchPostsData, fetchCommunityGeofence]);

  // Handler for quick filter changes (regular communities)
  const handleQuickFilterChange = (filter) => {
    setActiveQuickFilter(filter);
    fetchPostsData(
      null,
      selectedCommunity.id,
      false,
      {},
      filter
    );
  };

  const countActiveFilters = (filters) => {
    let count = 0;
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        if (Array.isArray(value) && value.length > 0) {
          count++;
        } else if (!Array.isArray(value)) {
          count++;
        }
      }
    });
    return count;
  };

  const handleApplyFilters = (filters) => {
    setCurrentFilters(filters);
    setActiveFiltersCount(countActiveFilters(filters));
    fetchPostsData(null, selectedCommunity?.id, false, filters);
  };

  const handleOpenFilterModal = () => {
    setIsFilterModalOpen(true);
  };

  const handleCloseFilterModal = () => {
    setIsFilterModalOpen(false);
  };

  // The requested community (navbar/modals switch communities with router.push).
  // Keyed on the id string: every history.replaceState gives useSearchParams a new
  // object, and depending on that object re-fetched and re-selected endlessly,
  // which kept resetting the open challenge card.
  const urlCommunityId = searchParams.get('communityId') || searchParams.get('community');

  // Fetch user communities
  const fetchUserCommunities = useCallback(async () => {
    try {
      setCommunitiesLoading(true);
      const response = await fetch('/api/user/community/followed-communities');

      if (!response.ok) {
        throw new Error('Failed to fetch communities');
      }

      const data = await response.json();
      setCommunities(data.communities);

      const communityIdFromUrl = urlCommunityId;
      let communityToSelect = null;

      if (communityIdFromUrl && data.communities.length > 0) {
        const matched = data.communities.find(c => c.id === parseInt(communityIdFromUrl));
        if (matched) {
          communityToSelect = matched;
        }
      }
      
      if (!communityToSelect && data.communities.length > 0) {
        communityToSelect = data.communities[0];
      }

      if (communityToSelect) {
        // Keep the same object when the community didn't change, so effects keyed on it don't re-run
        setSelectedCommunity(prev => (prev && prev.id === communityToSelect.id ? prev : communityToSelect));
        const url = new URL(window.location.href);
        if (url.searchParams.get('communityId') !== String(communityToSelect.id)) {
          url.searchParams.set('communityId', communityToSelect.id);
          window.history.replaceState({}, '', url.toString());
        }

        // Handle access overlays for all community types
        setShowApprovalOverlay(false);
        setShowAccessOverlay(false);
        
        if (!canAccessCommunityPosts(communityToSelect)) {
          if (communityToSelect.community_type_name === 'Infrastructure') {
            setShowAccessOverlay(true);
            // Set access status based on infrastructure community status
            if (communityToSelect.status === 'pending') {
              setAccessStatus('pending');
            } else {
              setAccessStatus('not_joined');
            }
          } else {
            setShowApprovalOverlay(true);
          }
        }
      }

    } catch (err) {
      console.error("Error fetching communities:", err);
      setError("Failed to load communities");
    } finally {
      setCommunitiesLoading(false);
    }
  }, [urlCommunityId]);

  // Update URL when community changes (only if it differs, to avoid needless router updates)
  useEffect(() => {
    if (selectedCommunity && typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.get('communityId') !== String(selectedCommunity.id)) {
        url.searchParams.set('communityId', selectedCommunity.id);
        window.history.replaceState({}, '', url.toString());
      }
    }
  }, [selectedCommunity]);

  // ADD THIS useEffect TO TRIGGER API CALL WHEN COMMUNITY IS SELECTED
  useEffect(() => {
    if (selectedCommunity && canAccessCommunityPosts(selectedCommunity)) {
      if (selectedCommunity.source === CHALLENGE_PAGE_SOURCE) {
        // Page data and outlines load once per page (see the challenge page effects)
        setIsLoading(false);
        setPostsItems([]);
        return;
      }
      fetchCommunityGeofence(selectedCommunity.id, selectedDistrict);
      fetchPostsData(null, selectedCommunity.id);
    }
  }, [selectedCommunity, selectedDistrict, fetchCommunityGeofence, fetchPostsData]);

  // Initialize communities
  useEffect(() => {
    fetchUserCommunities();
  }, [fetchUserCommunities]);

  // Auto-select first role for Infrastructure admin users
  useEffect(() => {
    if (isInfrastructureCommunity && isAdmin && infrastructureRoles.length > 0 && !selectedRole) {
      setSelectedRole(infrastructureRoles[0].id.toString());
    }
  }, [isInfrastructureCommunity, isAdmin, infrastructureRoles, selectedRole]);

  // Fetch data when selected role changes (Infrastructure)
  useEffect(() => {
    if (isInfrastructureCommunity && selectedCommunity && selectedRole) {
      fetchPostsData(null, selectedCommunity.id, false, {}, 'all', selectedRole);
    }
  }, [selectedRole, isInfrastructureCommunity]);

  // Update URL params when role changes
  useEffect(() => {
    if (isInfrastructureCommunity && selectedRole) {
      const newParams = new URLSearchParams(searchParams);
      newParams.set('role', selectedRole);
      router.push(`?${newParams.toString()}`, { scroll: false });
    }
  }, [selectedRole, isInfrastructureCommunity, router, searchParams]);

  // Unified marker management — Leaflet version
  useEffect(() => {
    const updateMarkersAsync = async () => {
      if (!mapRef || (Object.keys(groupedPosts).length === 0 && Object.keys(groupedRegistrations).length === 0)) return;

      const currentMarkers = existingMarkersRef.current;
      const newLocationKeys = new Set([...Object.keys(groupedPosts), ...Object.keys(groupedRegistrations)]);
      const existingLocationKeys = new Set(currentMarkers.keys());

      for (const locationKey of existingLocationKeys) {
        if (!newLocationKeys.has(locationKey)) {
          const marker = currentMarkers.get(locationKey);
          if (marker) { marker.remove(); currentMarkers.delete(locationKey); }
        }
      }

      const allMarkers = [];

      Object.keys(groupedPosts).forEach((locationKey) => {
        const [lat, lng] = locationKey.split(',').map(parseFloat);
        const postsAtLocation = groupedPosts[locationKey];
        const mainPost = postsAtLocation[0];

        if (mainPost.category && !selectedCategories.includes(mainPost.category)) {
          if (currentMarkers.has(locationKey)) { currentMarkers.get(locationKey).remove(); }
          return;
        }

        const allPostRead = areAllPostAtLocationRead(locationKey);
        const categoryData = postCategories.find(cat => cat.id === mainPost.category_id) ||
          { name: 'Default', shape: 'pin', icon_name: 'MapPin', color: '#6b7280' };
        const needsBlinking = isInfrastructureCommunity &&
          mainPost.issue_details &&
          mainPost.issue_details.assigned_to_user_id === user?.id &&
          mainPost.issue_details.status !== 'completed';
        const markerIconUrl = createPostCategoryMarkerIcon(categoryData, postsAtLocation.length, mainPost, allPostRead, needsBlinking);

        let marker = currentMarkers.get(locationKey);
        if (!marker) {
          const leafletIcon = L.icon({ iconUrl: markerIconUrl, iconSize: [36, 36], iconAnchor: [18, 36] });
          marker = L.marker([lat, lng], { icon: leafletIcon, zIndexOffset: 1 });
          marker.on('click', () => handleMarkerClick(locationKey));
          currentMarkers.set(locationKey, marker);
        } else {
          const leafletIcon = L.icon({ iconUrl: markerIconUrl, iconSize: [36, 36], iconAnchor: [18, 36] });
          marker.setIcon(leafletIcon);
        }
        allMarkers.push(marker);
      });

      if (clusterRef.current) {
        clusterRef.current.clearLayers();
        mapRef.removeLayer(clusterRef.current);
      }

      if (allMarkers.length > 0) {
        const cluster = L.markerClusterGroup({ maxClusterRadius: isInfrastructureCommunity ? 130 : 80 });
        allMarkers.forEach(m => cluster.addLayer(m));
        mapRef.addLayer(cluster);
        clusterRef.current = cluster;
      }

      markersRef.current = allMarkers;

      return () => {
        if (clusterRef.current) {
          clusterRef.current.clearLayers();
          if (mapRef) mapRef.removeLayer(clusterRef.current);
        }
      };
    };

    updateMarkersAsync();
  }, [mapRef, groupedPosts, selectedCategories, readPostIds, isInfrastructureCommunity, layerType, selectedDistrict]);

  // Unified geofence effect — Leaflet version
  useEffect(() => {
    if (!mapRef || !geofenceData) return;

    let hasCoords = false;
    const allLatLngs = [];
    const districtPolygonsData = [];
    const createdLayers = [];

    const processGeometry = (geometry, distName) => {
      const rings = geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates.flatMap(p => p);
      rings.forEach(ring => {
        const latLngs = ring.map(coord => [coord[1], coord[0]]);
        allLatLngs.push(...latLngs);
        hasCoords = true;
        districtPolygonsData.push({ latLngs, name: distName });
      });
    };

    if (geofenceData.type === 'FeatureCollection') {
      geofenceData.features.forEach(feature => {
        const distName = feature.properties.name || feature.properties.district;
        processGeometry(feature.geometry, distName);
      });
    } else if (geofenceData.type === 'Polygon' || geofenceData.type === 'MultiPolygon') {
      processGeometry(geofenceData, 'Area');
    }

    if (!hasCoords) return;

    const bounds = L.latLngBounds(allLatLngs);

    if (isInfrastructureCommunity) {
      districtPolygonsData.forEach(data => {
        const poly = L.polygon(data.latLngs, { color: '#3B82F6', fillColor: '#6B7280', fillOpacity: 0.4, weight: 2 }).addTo(mapRef);
        createdLayers.push(poly);
      });
      mapRef.fitBounds(bounds);
      mapRef.setZoom(16.5);
      setMinZoomLevel(16.5);
    } else {
      districtPolygonsData.forEach(data => {
        const isSelected = selectedDistrict && data.name.toLowerCase() === selectedDistrict.toLowerCase();
        const poly = L.polygon(data.latLngs, {
          color: isSelected ? '#2563EB' : '#3B82F6',
          weight: isSelected ? 4 : 2,
          fillColor: '#3B82F6',
          fillOpacity: isSelected ? 0.2 : 0.1,
        }).addTo(mapRef);
        poly.on('click', () => setSelectedDistrict(data.name));
        poly.on('mouseover', () => poly.setStyle({ fillOpacity: 0.3, weight: 4 }));
        poly.on('mouseout', () => poly.setStyle({ fillOpacity: isSelected ? 0.2 : 0.1, weight: isSelected ? 4 : 2 }));
        createdLayers.push(poly);
      });

      if (selectedDistrict) {
        const selData = districtPolygonsData.find(d => d.name.toLowerCase() === selectedDistrict.toLowerCase());
        if (selData) mapRef.fitBounds(L.latLngBounds(selData.latLngs));
      } else {
        mapRef.fitBounds(bounds);
      }
    }

    // Discovery dot markers when no district selected
    if (!isInfrastructureCommunity && !selectedDistrict && geofenceData.type === 'FeatureCollection') {
      geofenceData.features.forEach(feature => {
        const distName = feature.properties.name || feature.properties.district;
        const rings = feature.geometry.type === 'Polygon' ? feature.geometry.coordinates : feature.geometry.coordinates.flatMap(p => p);
        const pts = rings.flatMap(r => r.map(c => [c[1], c[0]]));
        if (!pts.length) return;
        const center = L.latLngBounds(pts).getCenter();
        const dotIcon = L.divIcon({
          html: '<div style="width:12px;height:12px;background:#fff;border:2px solid #2563EB;border-radius:50%;"></div>',
          iconSize: [12, 12], iconAnchor: [6, 6], className: ''
        });
        const m = L.marker(center, { icon: dotIcon, title: distName, zIndexOffset: 0 }).addTo(mapRef);
        m.on('click', () => {
          setSelectedDistrict(distName);
          mapRef.fitBounds(L.latLngBounds(pts));
        });
        createdLayers.push(m);
      });
    }

    return () => { createdLayers.forEach(layer => layer.remove()); };
  }, [mapRef, geofenceData, isInfrastructureCommunity, selectedDistrict]);

  // When an opened category's pins (or else the category groups) are outside the map's view, or
  // the pins are too close together to tell apart, move there. Waits for the zoom to the
  // district to end, because Leaflet ignores a move during a zoom animation.
  useEffect(() => {
    if (!mapRef || !categoryMarkers.length) return;
    const pins = categoryMarkers.filter(m => !m.isGroup);
    const timer = setTimeout(() => {
      const bounds = L.latLngBounds((pins.length ? pins : categoryMarkers).map(m => [m.lat, m.lng]));
      const corners = [bounds.getNorthWest(), bounds.getSouthEast()].map(c => mapRef.latLngToContainerPoint(c));
      const { x: width, y: height } = mapRef.getSize();
      const bunched = pins.length > 0 && corners[0].distanceTo(corners[1]) < Math.min(width, height) / 4;
      if (!mapRef.getBounds().contains(bounds) || (bunched && mapRef.getZoom() < 15)) {
        mapRef.fitBounds(bounds, { padding: [60, 60], maxZoom: pins.length ? 15 : 10 });
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [mapRef, categoryMarkers]);

  // Helper function to check if a point is inside a polygon (for Infrastructure right-click)
  const checkPointInPolygon = (point, polygon) => {
    const x = point.lat, y = point.lng;
    let inside = false;
    
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const xi = polygon[i].lat, yi = polygon[i].lng;
      const xj = polygon[j].lat, yj = polygon[j].lng;
      
      const intersect = ((yi > y) !== (yj > y)) &&
        (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
      
      if (intersect) inside = !inside;
    }
    
    return inside;
  };

  // Handle Leaflet map registration.
  const handleMapLoad = useCallback((map) => {
    setMapRef(map);

    const handleInteraction = () => {
      userHasInteractedRef.current = true;
    };

    const handleZoomStart = () => {
      if (!isInitialLoadRef.current && geofenceSetupCompleteRef.current) {
        userHasInteractedRef.current = true;
      }
    };

    map.on("dragstart", handleInteraction);
    map.on("click", handleInteraction);
    map.on("zoomstart", handleZoomStart);

    return () => {
      map.off("dragstart", handleInteraction);
      map.off("click", handleInteraction);
      map.off("zoomstart", handleZoomStart);
      setMapRef((currentMap) => (currentMap === map ? null : currentMap));
    };
  }, []);

  // Handle marker click
  const handleMarkerClick = useCallback((locationKey, index = 0) => {
    const [lat, lng] = locationKey.split(',').map(parseFloat);
    setSelectedLocation({ key: locationKey, lat, lng });
    setCurrentPostIndex(index);
  }, []);

  // Navigation functions
  const handleNextPost = () => {
    if (selectedLocation && groupedPosts[selectedLocation.key]) {
      const maxIndex = groupedPosts[selectedLocation.key].length - 1;
      setCurrentPostIndex((prev) => (prev < maxIndex ? prev + 1 : prev));
    }
  };

  const handlePrevPost = () => {
    setCurrentPostIndex((prev) => (prev > 0 ? prev - 1 : prev));
  };

  const handleLikePost = async (postId) => {
    try {
      const response = await fetch('/api/communities/post/like', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ postId }),
      });

      if (response.ok) {
        const data = await response.json();
        setPostLikes(prev => ({
          ...prev,
          [postId]: data.liked
        }));
        
        setPostLikeCounts(prev => ({
          ...prev,
          [postId]: data.liked 
            ? (prev[postId] || 0) + 1 
            : Math.max((prev[postId] || 0) - 1, 0)
        }));
      }
    } catch (error) {
      console.error('Failed to like post:', error);
    }
  };

  // Get current post item
  const getCurrentPostItem = () => {
    if (!selectedLocation || !groupedPosts[selectedLocation.key]) return null;
    return groupedPosts[selectedLocation.key][currentPostIndex];
  };

  const currentPost = getCurrentPostItem();
  const selectedPostGroup = selectedLocation ? groupedPosts[selectedLocation.key] : [];

  // Choose the appropriate MapCard based on community type
  const renderMapCard = () => {
    if (isInfrastructureCommunity) {
      return (
        <InfrastructureMapCard
          post={currentPost}
          user={user}
          onClose={() => {
            setSelectedLocation(null);
            setShowRegistrationDetails(false);
            setShowUserProfile(false);
            setCurrentRegistrationIndex(0);
          }}
          onPrev={handlePrevPost}
          onNext={handleNextPost}
          currentIndex={currentPostIndex}
          totalItems={selectedPostGroup.length}
          onLike={handleLikePost}
          isLiked={postLikes[currentPost?.id]}
          likeCount={postLikeCounts[currentPost?.id] || 0}
          onProfileClick={() => setShowUserProfile(true)}
          onApplyClick={() => setShowRegistrationModal(true)}
          showRegistrationDetails={showRegistrationDetails}
          onBackFromRegistration={() => setShowRegistrationDetails(false)}
          getCurrentRegistrationItem={getCurrentPostItem}
          currentRegistrationIndex={currentRegistrationIndex}
          showUserProfile={showUserProfile}
          onBackFromProfile={() => setShowUserProfile(false)}
        />
      );
    } else {
      return (
        <MapCard
          post={currentPost}
          user={user}
          onClose={() => {
            if (viewTimerRef.current) {
              clearTimeout(viewTimerRef.current);
              viewTimerRef.current = null;
            }
            
            if (currentPost) {
              markPostAsRead(currentPost.id);
            }
            setSelectedLocation(null);
            setShowRegistrationDetails(false);
            setShowUserProfile(false);
            setCurrentRegistrationIndex(0);
          }}
          onPrev={handlePrevPost}
          onNext={handleNextPost}
          readPostIds={readPostIds}
          currentIndex={currentPostIndex}
          totalItems={selectedPostGroup.length}
          onLike={handleLikePost}
          isLiked={postLikes[currentPost?.id]}
          likeCount={postLikeCounts[currentPost?.id] || 0}
          onProfileClick={() => setShowUserProfile(true)}
          onApplyClick={() => setShowRegistrationModal(true)}
          showRegistrationDetails={showRegistrationDetails}
          onBackFromRegistration={() => setShowRegistrationDetails(false)}
          getCurrentRegistrationItem={getCurrentPostItem}
          currentRegistrationIndex={currentRegistrationIndex}
          showUserProfile={showUserProfile}
          onBackFromProfile={() => setShowUserProfile(false)}
          isFromCommunity={true}
          communityRole={communityRole}
        />
      );
    }
  };

  return (
    <>
      <div className="relative">

        {/* Approval Pending Overlay for regular communities */}
        {showApprovalOverlay && selectedCommunity && !isInfrastructureCommunity && (
          <ApprovalPendingOverlay
            communityName={selectedCommunity.name}
            isMobile={isMobile}
          />
        )}

        {/* Infrastructure Access Overlay for Infrastructure communities */}
        {showAccessOverlay && isInfrastructureCommunity && (
          <InfrastructureAccessOverlay
            infrastructureName={selectedCommunity?.name || 'this infrastructure'}
            accessStatus={accessStatus}
            isMobile={isMobile}
            onJoinRequest={() => handleJoinInfrastructure(selectedCommunity?.id)}
          />
        )}

        {/* Infrastructure Roles Bar for Infrastructure Admin */}
        {isInfrastructureCommunity && isAdmin && infrastructureRoles.length > 0 && (
          <InfrastructureRolesBar
            infrastructureRoles={infrastructureRoles}
            selectedRole={selectedRole}
            onRoleChange={setSelectedRole}
            isLoading={isLoading}
          />
        )}

        {/* Page Access Overlay for Infrastructure communities */}
        {/* {showAccessOverlay && pageAccessData && isInfrastructureCommunity && (
          <PageAccessOverlay
            pageName={pageAccessData.pageName || 'this page'}
            accessStatus={accessStatus}
            isMobile={isMobile}
            onJoinRequest={() => handleJoinPage(selectedCommunity?.id)}
          />
        )} */}

        {/* Page Roles Bar for Infrastructure Admin */}
        {/* {isInfrastructureCommunity && isAdmin && pageRoles.length > 0 && (
          <PageRolesBar
            pageRoles={pageRoles}
            selectedRole={selectedRole}
            onRoleChange={setSelectedRole}
            isLoading={isLoading}
          />
        )} */}

        <CommunityPostCreation
          isOpen={showModal}
          onClose={() => setShowModal(false)}
          communityId={selectedCommunity?.id}
        />

        {/* Filter Controls - Top Right */}
        <div className="absolute top-3 right-4 z-10 flex items-end gap-2">
          {selectedCommunity && (
            <>
              {isMobile ? (
                <div className="flex gap-2 items-end">
                  <MobileFilterDropdown
                    selectedCategories={selectedCategories}
                    setSelectedCategories={setSelectedCategories}
                    showFiltersDropdown={showFiltersDropdown}
                    setShowFiltersDropdown={setShowFiltersDropdown}
                    buttonStyle={buttonStyle}
                    postCategories={postCategories}
                    fetchPostsData={fetchPostsData}
                    mapRef={mapRef}
                  />
                </div>
              ) : (
                <div className="flex gap-2">
                  <PostFilterPanel
                    selectedCategories={selectedCategories}
                    setSelectedCategories={setSelectedCategories}
                    buttonStyle={buttonStyle}
                    postCategories={postCategories}
                    getCategoryByName={getCategoryByName}
                  />

                  {!isInfrastructureCommunity && (
                    <ResetMapButton
                      mapRef={mapRef}
                      fetchPostsData={fetchPostsData}
                      setSelectedLocation={setSelectedLocation}
                      id={selectedCommunity?.id}
                      isMobile={isMobile}
                      buttonStyle={buttonStyle}
                    />
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Mobile Reset Button for regular communities */}
        {isMobile && !isInfrastructureCommunity && (
          <div className="absolute right-1 z-10" style={{ bottom: '238px' }}>
            <ResetMapButton
              mapRef={mapRef}
              fetchPostsData={fetchPostsData}
              setSelectedLocation={setSelectedLocation}
              id={selectedCommunity?.id}
              isMobile
              buttonStyle={buttonStyle}
            />
          </div>
        )}

        {/* Show message when no posts */}
        {!isLoading && selectedCommunity && !isChallengePage && postsItems.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/80 backdrop-blur-sm z-5">
            <div className="text-center p-8 bg-white rounded-lg shadow-lg border border-gray-200">
              <Briefcase size={48} className="mx-auto text-gray-400 mb-4" />
              <h3 className="text-lg font-semibold text-gray-800 mb-2">
                {isInfrastructureCommunity && selectedRole 
                  ? `No ${currentRoleName} Posts Found`
                  : 'No Posts Found'
                }
              </h3>
              <p className="text-gray-600">
                {isInfrastructureCommunity && selectedRole
                  ? `No posts available for the ${currentRoleName} role`
                  : 'No posts available for your role'
                }
              </p>
            </div>
          </div>
        )}



        <div style={containerStyle} className="relative z-0">
          <MapContainer
            center={[mapCenter.lat, mapCenter.lng]}
            zoom={mapZoom}
            style={{ width: '100%', height: '100%', zIndex: 0 }}
            zoomControl={false}
            attributionControl={true}
            minZoom={isInfrastructureCommunity ? minZoomLevel : 2}
            maxZoom={isInfrastructureCommunity ? 22 : 18}
          >
            <MapInstanceBridge onReady={handleMapLoad} />
            <TileLayer
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            />

            {(() => {
              const MapEvents = () => {
                useMapEvents({
                  click: () => {
                    if (contextMenu) setContextMenu(null);
                    if (activeCategoryMarker) setActiveCategoryMarker(null);
                  },
                  contextmenu: (e) => {
                    if (!isInfrastructureCommunity || !geofenceData) return;
                    const clickedLat = e.latlng.lat;
                    const clickedLng = e.latlng.lng;
                    const districtPolygonsData = geofenceData.features.map(feature => {
                      const path = feature.geometry.coordinates[0].map(coord => ({ lat: coord[1], lng: coord[0] }));
                      return { path };
                    });
                    const isInsideGeofence = checkPointInPolygon({ lat: clickedLat, lng: clickedLng }, districtPolygonsData[0].path);
                    if (isInsideGeofence) {
                      setContextMenu({
                        position: { lat: clickedLat, lng: clickedLng },
                        pixelPosition: { x: e.originalEvent.clientX, y: e.originalEvent.clientY }
                      });
                      setClickedLocation({ lat: clickedLat, lng: clickedLng });
                    }
                  }
                });
                return null;
              };
              return <MapEvents />;
            })()}

            {/* Custom Map Type Controls */}
            <MapTypeControls mapRef={mapRef} buttonStyle={buttonStyle}/>

            {/* Community Quick Actions for District communities */}
            {user?.role_name === "official_user" && isDistrictCommunity &&(
              <div className="absolute right-1.5 z-[1000]" style={{ bottom: isMobile ? '300px' : '200px' }}>
                <CommunityQuickActions
                  activeFilter={activeQuickFilter}
                  onFilterChange={handleQuickFilterChange}
                  communityType={"city"}
                  isMobile={isMobile}
                />
              </div>
            )}

            {/* Custom Zoom Controls */}
            <ZoomControls mapRef={mapRef} isMobile={isMobile}/>

            {currentPost && (
              <Popup
                position={[selectedLocation.lat, selectedLocation.lng]}
                onClose={() => {
                  setSelectedLocation(null);
                  setShowRegistrationDetails(false);
                  setShowUserProfile(false);
                  setCurrentRegistrationIndex(0);
                }}
                closeButton={false}
                autoPan={false}
                className="custom-popup"
              >
                <div style={{ maxWidth: window.innerWidth < 640 ? 280 : 320 }}>
                  {renderMapCard()}
                </div>
              </Popup>
            )}

            {/* Context Menu for Right Click (Infrastructure only) */}
            {contextMenu && isInfrastructureCommunity && (
              <Popup
                position={[contextMenu.position.lat, contextMenu.position.lng]}
                onClose={() => setContextMenu(null)}
                closeButton={false}
                autoPan={false}
                className="custom-popup"
              >
                <div className="relative bg-white rounded-lg shadow-lg" style={{ maxWidth: 200 }}>
                  <button
                    onClick={() => setContextMenu(null)}
                    className="absolute top-1 right-1 text-gray-400 hover:text-gray-600 transition-colors"
                  >
                    <X size={14} />
                  </button>

                  <div className="pt-6 pb-2 px-2 space-y-1">
                    <button
                      onClick={() => {
                        setSelectedCategory({ id: 1, name: "Posts", post_type: "general" });
                        setSelectedPostType("general");
                        setIsCreatePostModalOpen(true);
                        setContextMenu(null);
                      }}
                      className="w-full flex items-center gap-3 px-3 py-2 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors text-sm text-blue-700"
                    >
                      Create Post
                    </button>

                    <button
                      onClick={() => {
                        setSelectedCategory({ id: 53, name: "Event", post_type: "personal_event" });
                        setSelectedPostType("personal_event");
                        setIsCreateEventModalOpen(true);
                        setContextMenu(null);
                      }}
                      className="w-full flex items-center gap-3 px-3 py-2 bg-green-50 hover:bg-green-100 rounded-md transition-colors text-sm text-green-700"
                    >
                      Create Event
                    </button>

                    <button
                      onClick={() => {
                        setIsIssueModalOpen(true);
                        setContextMenu(null);
                      }}
                      className="w-full flex items-center gap-3 px-3 py-2 bg-red-50 hover:bg-red-100 rounded-md transition-colors text-sm text-red-700"
                    >
                      Report Issue
                    </button>
                  </div>
                </div>
              </Popup>
            )}

            {/* Static Category Markers */}
            {isChallengePage && categoryMarkers.map((marker, index) => {
              const isGroup = marker.isGroup;
              const isActive = activeCategoryMarker === marker.id;
              const iconUrl = getMarkerIcon(marker.category, isActive, isGroup);
              
              const leafletIcon = L.icon({
                iconUrl: iconUrl,
                iconSize: [40, 40],
                iconAnchor: [20, 40]
              });

              return (
                <Marker
                  key={marker.id || index}
                  position={[marker.lat, marker.lng]}
                  icon={leafletIcon}
                  eventHandlers={{
                    click: () => {
                      if (isGroup) {
                        setExpandedCategory(marker.category);
                      } else {
                        setActiveCategoryMarker(marker.id);
                      }
                    }
                  }}
                />
              );
            })}

            {/* Active Category InfoWindow */}
            {isChallengePage && activeMarkerData && activePopupPosition && (() => {
              const markerData = activeMarkerData;
              const { badge } = categoryStyle(markerData.category);
              const isCompleted = completedItemIds.has(markerData.id);
              return (
                <Popup
                  position={activePopupPosition}
                  closeButton={false}
                  autoPan={false}
                  className="custom-popup"
                >
                  <div className={`bg-white rounded-[2rem] overflow-hidden font-sans relative w-[280px] sm:w-[320px] max-w-[calc(100vw-60px)] transition-all duration-300 scrollbar-none overflow-x-hidden ${deniedItemIds.has(markerData.id) ? 'opacity-50 grayscale pointer-events-none' : ''}`}>
                    {/* Refined Header (Reference Style) */}
                    <div className="px-5 py-4 flex items-center justify-between bg-white">
                      <div className="flex items-center gap-2">
                         <div className={`p-1.5 rounded-lg text-white ${badge}`}>
                           <CategoryIcon category={markerData.category} size={14} />
                         </div>
                         <span className="text-[10px] font-black uppercase text-gray-900 tracking-widest">{markerData.category}</span>
                         {isCompleted && (
                           <span className="flex items-center gap-1 text-[9px] font-black uppercase text-green-600 tracking-widest">
                             <CheckCircle size={12} /> Done
                           </span>
                         )}
                      </div>
                      <div className="flex items-center gap-2">
                         <button 
                           onClick={() => { setActiveCategoryMarker(null); setActiveCardTab('Rules'); }}
                           className="p-1 text-gray-300 hover:text-gray-600"
                         >
                           <X size={18} />
                         </button>
                      </div>
                    </div>

                    {/* Body Content */}
                    <div className="px-5 pb-5">
                      {/* Image */}
                      <div className="h-40 w-full rounded-2xl overflow-hidden mb-4 shadow-sm border border-gray-50">
                        <img src={markerData.image} alt={markerData.title} className="w-full h-full object-cover" />
                      </div>
                      
                      {/* Title */}
                      <h3 className="font-black text-gray-900 text-lg leading-snug mb-2 tracking-tight">
                        {markerData.title}
                      </h3>

                      {/* Meta Data (Optional fields) */}
                      <div className="flex items-center gap-3 mb-4">
                         <div className="flex items-center gap-1.5 bg-blue-50 px-2 py-1 rounded-md">
                            <span className="text-[9px] font-black text-blue-600 uppercase tabular-nums">Entry: {markerData.entryFee || 'Free'}</span>
                         </div>
                         {markerData.price && (
                           <div className="flex items-center gap-1.5 bg-green-50 px-2 py-1 rounded-md">
                              <span className="text-[9px] font-black text-green-600 uppercase tabular-nums">Price: {markerData.price}</span>
                           </div>
                         )}
                      </div>

                      {/* Footer Button (Reference Style) */}
                      <button 
                        onClick={() => {
                          setDetailItem(markerData);
                          setIsDetailModalOpen(true);
                          setActiveCategoryMarker(null);
                          setActiveCardTab('Rules'); 
                        }}
                        className="w-full bg-blue-600 hover:bg-blue-700 text-white font-black py-3.5 rounded-xl shadow-lg shadow-blue-200 transition-all flex items-center justify-center gap-2 tracking-widest text-xs uppercase"
                      >
                        Next <ChevronRight size={16} className="ml-1" />
                      </button>
                    </div>
                  </div>
                </Popup>
              );
            })()}
          </MapContainer>
        </div>

        {isChallengePage && (
          <>
            {/* Unified Discovery FAB - Bottom Right */}
            <div className={`fixed z-[120] flex flex-col items-end gap-3 transition-all duration-300 ${
              isMobile ? 'bottom-32 right-3' : 'bottom-6 right-6'
            }`}>
              {/* Context-Aware Category Icons (Persistent) */}
              <div className="flex flex-col items-end gap-3 mb-2 animate-in fade-in slide-in-from-bottom-5 duration-300">
                {[
                  { id: 'Challenges', icon: Target, color: 'text-orange-500', bg: 'bg-orange-50', border: 'border-orange-200', always: true, label: 'Challenges' },
                  { id: 'Places', icon: MapPin, color: 'text-green-500', bg: 'bg-green-50', border: 'border-green-200', always: false, label: 'Places' },
                  { id: 'Food', icon: Utensils, color: 'text-red-500', bg: 'bg-red-50', border: 'border-red-200', always: false, label: 'Food' },
                  { id: 'Activity', icon: Activity, color: 'text-cyan-500', bg: 'bg-cyan-50', border: 'border-cyan-200', always: false, label: 'Activity' },
                  { id: 'Events', icon: Calendar, color: 'text-violet-500', bg: 'bg-violet-50', border: 'border-violet-200', always: false, label: 'Events' },
                ].filter(cat => selectedDistrict && (cat.always || selectedDistrict)).reverse().map((cat) => (
                  <div key={cat.id} className="flex items-center gap-3 group">
                    <span className="bg-gray-900/90 backdrop-blur-md text-white text-[9px] font-black px-3 py-1.5 rounded-full shadow-2xl uppercase tracking-[0.15em] border border-white/10 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                      {cat.label}
                    </span>
                    <button
                      onClick={() => {
                        setSelectedStateCategory(cat.id === selectedStateCategory ? null : cat.id);
                        setSelectedSubCategory(null);
                        // Center map on selection if needed
                      }}
                      className={`w-12 h-12 rounded-full shadow-2xl flex items-center justify-center transition-all duration-300 hover:scale-110 active:scale-95 backdrop-blur-md ${
                        selectedStateCategory === cat.id
                          ? 'bg-blue-600 text-white ring-4 ring-blue-100' 
                          : 'bg-white/95 text-gray-700 border border-white/20'
                      }`}
                    >
                      <cat.icon className={`w-5 h-5 ${selectedStateCategory === cat.id ? 'text-white' : cat.color}`} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {/* Create Post Modal for Infrastructure */}
        {isInfrastructureCommunity && (
          <>
            <CreateInfrastructurePostModal
              isOpen={isCreatePostModalOpen}
              onClose={() => {
                setIsCreatePostModalOpen(false);
                setClickedLocation(null);
              }}
              onBack={() => {
                setIsCreatePostModalOpen(false);
                setClickedLocation(null);
              }}
              pageId={selectedCommunity?.id}
              preSelectedCategory={selectedCategory}
              preSelectedPostType={selectedPostType}
              initialLatitude={clickedLocation?.lat}
              initialLongitude={clickedLocation?.lng}
            />

            <CreateInfrastructurePostModal
              isOpen={isCreateEventModalOpen}
              onClose={() => {
                setIsCreateEventModalOpen(false);
                setClickedLocation(null);
              }}
              onBack={() => {
                setIsCreateEventModalOpen(false);
                setClickedLocation(null);
              }}
              pageId={selectedCommunity?.id}
              preSelectedCategory={selectedCategory}
              preSelectedPostType={selectedPostType}
              initialLatitude={clickedLocation?.lat}
              initialLongitude={clickedLocation?.lng}
            />

            <CreateInfrastructurePostModal
              isOpen={isIssueModalOpen}
              onClose={() => {
                setIsIssueModalOpen(false);
                setClickedLocation(null);
              }}
              onBack={() => {
                setIsIssueModalOpen(false);
                setClickedLocation(null);
              }}
              pageId={selectedCommunity?.id}
              preSelectedPostType="issue"
              initialLatitude={clickedLocation?.lat}
              initialLongitude={clickedLocation?.lng}
            />
          </>
        )}

        <RequirementModal
          isOpen={showRequirementModal}
          onClose={() => setShowRequirementModal(false)}
          requirementData={requirementData}
          communityId={selectedCommunity?.id}
          onComplete={() => {
            setShowRequirementModal(false);
          }}
        />

        {layerType && (
          <FilterModal
            isOpen={isFilterModalOpen}
            onClose={handleCloseFilterModal}
            layerType={layerType}
            currentFilters={currentFilters}
            onApplyFilters={handleApplyFilters}
          />
        )}

        {showRegistrationModal && (
          <PostRegistrationModal
            isOpen={showRegistrationModal}
            onClose={() => setShowRegistrationModal(false)}
            post={currentPost}
            onSubmit={(result) => console.log('Registration successful:', result)}
          />
        )}

        {/* Loading overlay */}
        {(isLoading || (isChallengePage && (itemsLoading || (!challengePage && !error)))) && (
          <div className="absolute top-4 left-1/2 transform -translate-x-1/2 bg-white py-2 px-4 rounded-full shadow-md z-10">
            <div className="flex items-center space-x-2"> 
              <Loader2 className="animate-spin h-5 w-5 text-blue-600" />
              <span>
                {isInfrastructureCommunity && currentRoleName 
                  ? `Loading ${currentRoleName} Data...` 
                  : 'Loading Data...'
                }
              </span>
            </div>
          </div>
        )}

        {/* Error message */}
        {error && (
          <div className="absolute top-4 left-1/2 transform -translate-x-1/2 bg-red-100 text-red-700 py-2 px-4 rounded-full shadow-md z-10">
            {error}
          </div>
        )}

        {/* --- Advanced Redesign UI Components --- */}

        {/* 1. Left-side Accepted Items Stack */}
        <div className="fixed left-4 top-24 z-50 flex flex-col gap-2 pointer-events-none">
          {/* The latest 5; older ones stay accepted and are on the map */}
          {acceptedItems.slice(-5).map((item) => (
            <button
              key={item.id}
              onClick={() => {
                setDetailItem(item);
                setIsDetailModalOpen(true);
                setActiveCardTab('Rules');
              }}
              className={`pointer-events-auto h-8 px-4 rounded-full shadow-lg border border-white flex items-center justify-center text-white transition-all transform hover:scale-105 active:scale-95 animate-in slide-in-from-left duration-300 max-w-[160px] group ${categoryStyle(item.category).chip}`}
            >
              <span className="text-[9px] font-black uppercase tracking-widest truncate">
                {item.title.length > 10 ? `${item.title.substring(0, 10)}...` : item.title}
              </span>
            </button>
          ))}
        </div>

        {/* 2. Right-side Sliding Modal (60% width) */}
        {isDetailModalOpen && detailItem && (
          <div className="fixed inset-0 z-[100] flex justify-end pointer-events-none">
            {/* Backdrop click to close */}
            <div 
              className="absolute inset-0 bg-black/20 backdrop-blur-[2px] pointer-events-auto" 
              onClick={() => setIsDetailModalOpen(false)}
            />
            
            <div className={`
              ${isMobile ? 'w-[85%] h-[85%] my-auto mr-0 rounded-l-[2.5rem]' : 'w-[25%] h-[80%] my-[10vh] mr-0 rounded-l-[3rem]'} 
              bg-white shadow-[-20px_0_60px_rgba(0,0,0,0.1)] pointer-events-auto animate-in slide-in-from-right duration-500 flex flex-col relative overflow-hidden border border-gray-100/50
            `}>
              
              {/* 1. Top Header Refined */}
              <div className="bg-white p-4 flex items-center justify-between border-b border-gray-50 flex-shrink-0">
                <div className="flex items-center gap-3">
                  <div className={`p-2 rounded-full text-white shadow-sm ${categoryStyle(detailItem.category).badge}`}>
                    <CategoryIcon category={detailItem.category} size={16} />
                  </div>
                  <span className="font-black text-blue-600 text-[10px] md:text-xs tracking-[0.2em] uppercase">
                    {detailItem.category} {detailItem.tags?.[0] && `/ ${detailItem.tags[0]}`}
                  </span>
                </div>
                <button 
                  onClick={() => setIsDetailModalOpen(false)}
                  className="bg-gray-100 hover:bg-gray-200 p-2 rounded-full transition-colors"
                >
                  <X size={20} className="text-gray-500" />
                </button>
              </div>

              {/* Scrollable Content Wrapper */}
              <div className="flex-1 overflow-y-auto scrollbar-none">
                {/* 2. Logo Section (Hotel Name as Logo Text) */}
                <div className="py-4 md:py-6 flex flex-col items-center justify-center bg-white border-b border-gray-50/50">
                  {detailItem.logo ? (
                    <img src={detailItem.logo} className="h-8 md:h-12 object-contain mb-1" alt="brand-logo" />
                  ) : null}
                  <div className="text-xs md:text-sm font-black text-blue-600 uppercase tracking-[0.2em] text-center px-4 leading-tight opacity-80">
                    {detailItem.title}
                  </div>
                </div>

                {/* 3. Main Image */}
                <div className="px-6">
                  <div className="rounded-[2rem] overflow-hidden shadow-lg h-48 md:h-64 relative">
                    <img src={detailItem.image} className="w-full h-full object-cover" alt="" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
                  </div>
                </div>

                {/* 4. Title Section */}
                {/* 4. Title Section (Dish Name as Primary Title) */}
                <div className="px-6 py-4 md:py-6 text-center">
                  <h2 className="text-gray-900 text-xl md:text-3xl font-black tracking-tight leading-tight uppercase">
                    {detailItem.foodName || detailItem.title}
                  </h2>
                </div>

                {/* 5. Tabs Layout (Client Style) */}
                <div className="flex px-6 border-b border-gray-100 bg-gray-50/50">
                  {['Rules', 'People', 'Leaderboard'].map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setActiveCardTab(tab)}
                      className={`flex-1 py-4 text-xs font-black uppercase tracking-widest relative transition-all ${
                        activeCardTab === tab ? 'text-blue-600' : 'text-gray-400'
                      }`}
                    >
                      {tab}
                      {activeCardTab === tab && (
                        <div className="absolute bottom-0 left-0 right-0 h-1 bg-blue-600 rounded-t-full mx-4" />
                      )}
                    </button>
                  ))}
                </div>

                <div className="px-6 py-6 mb-8 min-h-[100px]">
                  {activeCardTab === 'Rules' && (
                    <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
                      <p className="text-gray-600 text-base md:text-lg leading-relaxed mb-6">{detailItem.description}</p>
                      
                      <div className="grid grid-cols-2 gap-3 mb-6">
                          <div className="bg-blue-50 p-4 rounded-[1.5rem] border border-blue-100 flex flex-col justify-center text-center">
                            <span className="text-[9px] uppercase font-black text-blue-400 tracking-widest block mb-1">Price</span>
                            <span className="text-lg md:text-xl font-black text-blue-700 leading-none">{detailItem.price || detailItem.entryFee}</span>
                          </div>
                          <div className="bg-yellow-50 p-4 rounded-[1.5rem] border border-yellow-100 flex flex-col justify-center text-center">
                            <span className="text-[9px] uppercase font-black text-yellow-500 tracking-widest block mb-1">Prize</span>
                            <span className="text-lg md:text-xl font-black text-yellow-700 leading-none">{detailItem.prize}</span>
                          </div>
                      </div>
                    </div>
                  )}
                  {activeCardTab === 'People' && (
                    <div className="space-y-6">
                      {!detailActivity ? (
                        <div className="flex justify-center py-6"><Loader2 className="animate-spin h-6 w-6 text-blue-600" /></div>
                      ) : detailActivity.people.length === 0 ? (
                        <p className="text-center text-sm text-gray-400 font-medium py-6">
                          No one has completed this yet. Accept it and be the first!
                        </p>
                      ) : detailActivity.people.map((person) => (
                        <div key={person.id} className="bg-gray-50/50 rounded-2xl p-4 border border-gray-100">
                           <div className="flex items-center justify-between mb-4">
                              <div className="flex items-center gap-3">
                                <Avatar src={person.avatar} name={person.name} className="w-10 h-10" />
                                <div>
                                  <p className="font-bold text-gray-800">{person.isMe ? 'You' : person.name}</p>
                                  <p className="text-xs text-gray-400">{timeAgo(person.date)}</p>
                                </div>
                              </div>
                              {!person.isMe && (
                                <button className="bg-blue-600 text-white px-4 py-1.5 rounded-full text-xs font-bold hover:bg-blue-700 transition-colors">Follow</button>
                              )}
                           </div>
                           <p className="text-sm font-bold text-green-600 mb-4 flex items-center gap-2">
                             <CheckCircle size={16} /> {person.description}
                           </p>
                           {person.certification && (
                             <img src={person.certification} className="w-full h-40 object-cover rounded-xl mb-4" alt="" />
                           )}
                           {person.caption && <p className="text-sm text-gray-600 mb-4">{person.caption}</p>}
                           <div className="flex items-center gap-6 text-gray-400">
                              <button
                                onClick={() => progressSignedIn && togglePersonLike(person)}
                                disabled={!progressSignedIn}
                                title={progressSignedIn ? (person.liked ? 'Unlike' : 'Like') : 'Sign in to like'}
                                className={`flex items-center gap-1.5 transition-colors ${person.liked ? 'text-red-500' : 'hover:text-red-500'}`}
                              >
                                <Heart size={16} fill={person.liked ? 'currentColor' : 'none'} /> <span className="text-xs font-black">{person.likes}</span>
                              </button>
                           </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {activeCardTab === 'Leaderboard' && (
                    <div className="space-y-4">
                      {!detailActivity ? (
                        <div className="flex justify-center py-6"><Loader2 className="animate-spin h-6 w-6 text-blue-600" /></div>
                      ) : detailActivity.leaderboard.length === 0 ? (
                        <p className="text-center text-sm text-gray-400 font-medium py-6">
                          No points earned on this page yet.
                        </p>
                      ) : detailActivity.leaderboard.map((entry, idx) => (
                         <div key={entry.user_id} className={`flex items-center justify-between p-4 rounded-2xl border ${idx === 0 ? 'bg-yellow-50 border-yellow-200' : entry.isMe ? 'bg-blue-50 border-blue-200' : 'bg-gray-50 border-gray-100'}`}>
                            <div className="flex items-center gap-4">
                              <span className={`text-xl font-black ${idx === 0 ? 'text-yellow-600' : 'text-gray-300'}`}>#{entry.rank}</span>
                              <Avatar src={entry.avatar} name={entry.name} className="w-10 h-10" />
                              <span className="font-black text-gray-800">{entry.isMe ? 'You' : entry.name}</span>
                            </div>
                            <div className="text-right">
                              <p className="text-xl font-black text-blue-600">{entry.points}</p>
                              <p className="text-[10px] uppercase font-bold text-gray-400 tracking-tighter">Points</p>
                            </div>
                         </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 6. Info Blocks (Yellow boxes Refined) */}
                <div className="grid grid-cols-2 gap-3 px-6 mb-6 mt-auto flex-shrink-0">
                  <div className="bg-[#FFFCE4] border border-[#FFD700] p-3 rounded-[1.5rem] text-center shadow-sm">
                    <p className="text-[9px] font-black text-gray-400 tracking-widest uppercase mb-1">DISTANCE</p>
                    <p className="text-gray-900 text-base md:text-lg font-black">{detailDistance || '—'}</p>
                  </div>
                  <div className="bg-[#FFFCE4] border border-[#FFD700] p-3 rounded-[1.5rem] text-center shadow-sm">
                    <p className="text-[9px] font-black text-gray-400 tracking-widest uppercase mb-1">PRICE</p>
                    <p className="text-gray-900 text-base md:text-lg font-black">
                      {detailItem.price || detailItem.prize || detailItem.entryFee}
                    </p>
                  </div>
                </div>
              </div>

              {/* 7. Full-width Sticky Footer (Refined States) */}
              {completedItemIds.has(detailItem.id) ? (
                // State 0: Completed (saved in user_challenges)
                <div className="p-6 bg-green-50 text-center font-black text-xs uppercase tracking-widest text-green-600 border-t border-green-100 flex-shrink-0 flex items-center justify-center gap-2">
                  <CheckCircle size={18} /> Completed
                </div>
              ) : acceptedItems.find(i => i.id === detailItem.id) ? (
                // State 1: Already Accepted - Show Scan and Route
                <div className="flex h-16 md:h-20 flex-shrink-0 border-t border-gray-100">
                  <button
                    onClick={() => {
                      // Route to the item's real location (or its marker when it has none)
                      const target = itemLatLng(detailItem);
                      if (target) window.open(`https://www.google.com/maps/dir/?api=1&destination=${target.lat},${target.lng}`, '_blank', 'noopener');
                    }}
                    className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-black text-sm md:text-base tracking-widest flex items-center justify-center gap-2 transition-all"
                  >
                    <Navigation2 size={20} /> SHOW ROUTE
                  </button>
                  <button 
                    onClick={() => {
                      if (!detailItemNear) {
                        toast.error(userPosition
                          ? 'You must be closer to the location to complete this!'
                          : 'Turn on location to complete this');
                        return;
                      }
                      setQrError(null);
                      setIsQRModalOpen(true);
                    }}
                    className={`flex-1 font-black text-sm md:text-base tracking-widest flex items-center justify-center gap-2 transition-all ${detailItemNear
                      ? 'bg-orange-500 hover:bg-orange-600 text-white border-l border-white/10'
                      : 'bg-gray-200 text-gray-400 cursor-not-allowed'}`}
                  >
                    {detailItemNear ? <><QrCode size={20} /> SCAN QR</> : 'TOO FAR AWAY'}
                  </button>
                </div>
              ) : deniedItemIds.has(detailItem.id) ? (
                // State 2: Declined
                <div className="p-6 bg-gray-50 text-center font-black text-[10px] uppercase tracking-widest text-gray-400 border-t border-gray-100 flex-shrink-0">
                    Item Hidden
                </div>
              ) : (
                // State 3: Default - Accept or Hide
                <div className="flex h-14 md:h-20 flex-shrink-0">
                  <button
                    onClick={() => handleAcceptItem(detailItem)}
                    className="flex-1 bg-[#00C853] hover:bg-[#00B248] text-white font-black text-base md:text-xl tracking-[0.1em] transition-colors"
                  >
                    ACCEPT
                  </button>
                  <button
                    onClick={() => handleHideItem(detailItem)}
                    className="flex-1 bg-[#FF0000] hover:bg-[#E60000] text-white font-black text-base md:text-xl tracking-[0.1em] transition-colors"
                  >
                    HIDE
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 3. Center QR Scanning Modal (90% width/height) */}
        {isQRModalOpen && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-6">
            <div className="absolute inset-0 bg-black/80 backdrop-blur-xl" onClick={() => !qrScanning && !qrChecking && closeQrModal()} />
            
            <div className="relative w-[90%] max-w-2xl bg-white rounded-[40px] overflow-hidden shadow-2xl animate-in zoom-in duration-300">
               <button 
                 onClick={closeQrModal}
                 className="absolute top-6 right-6 z-50 bg-gray-100 p-2 rounded-full"
               >
                 <X size={24} />
               </button>

               <div className="p-10 text-center">
                  <h2 className="text-4xl font-black mb-2">Scan QR Code</h2>
                  <p className="text-gray-500 mb-10 font-medium">Position the QR code within the frame to verify</p>
                  
                  {/* Camera frame */}
                  <div className="relative aspect-square w-full max-w-sm mx-auto mb-10 overflow-hidden rounded-[2rem] border-4 border-dashed border-blue-500/30 p-4">
                    <div className="absolute inset-0 flex items-center justify-center opacity-10">
                      <Cpu size={200} />
                    </div>
                    
                    {qrScanning && (
                      <div className="absolute top-0 left-0 w-full h-1 bg-blue-500 shadow-[0_0_20px_rgba(59,130,246,0.8)] animate-pulse-scan" style={{
                        animation: 'scan 2.5s infinite linear'
                      }} />
                    )}

                    {qrSuccess ? (
                      <div className="h-full w-full flex flex-col items-center justify-center bg-gradient-to-br from-[#00C853] to-[#00E676] text-white animate-in zoom-in duration-500 rounded-[1.5rem] shadow-inner">
                        <div className="relative mb-4">
                           <CheckCircle size={80} className="relative z-10" />
                           <div className="absolute inset-0 bg-white/20 blur-2xl rounded-full animate-pulse" />
                        </div>
                        <h3 className="text-3xl font-black mb-1 drop-shadow-md">SUCCESS!</h3>
                        <p className="font-bold text-lg opacity-90 mb-4 tracking-wide">Verification Complete</p>
                        <div className="bg-white/20 backdrop-blur-md px-6 py-2 rounded-full border border-white/30 animate-bounce">
                           <span className="text-xl font-black">+ {earnedPoints} POINTS</span>
                        </div>
                      </div>
                    ) : qrScanning ? (
                      <QrScanner
                        onScan={handleQrScanned}
                        onError={handleQrCameraError}
                        className="h-full w-full object-cover rounded-[1.5rem]"
                      />
                    ) : (
                      <div className="h-full w-full bg-gray-50 flex items-center justify-center text-gray-300">
                        <Star size={100} className={qrChecking ? 'animate-pulse' : ''} />
                      </div>
                    )}
                  </div>

                  {qrError && !qrSuccess && (
                    <p className="text-sm font-bold text-red-600 mb-4">{qrError}</p>
                  )}
                  {!qrSuccess && (
                    <button
                      onClick={startQrScan}
                      disabled={qrScanning || qrChecking}
                      className={`w-full py-5 rounded-3xl text-xl font-black transition-all ${
                        qrScanning || qrChecking ? 'bg-gray-100 text-gray-400 cursor-not-allowed' : 'bg-blue-600 text-white hover:bg-blue-700 shadow-2xl shadow-blue-200'
                      }`}
                    >
                      {qrScanning ? 'Scanning...' : qrChecking ? 'Verifying...' : 'Scan QR Code'}
                    </button>
                  )}
               </div>
            </div>
            
            <style jsx>{`
               @keyframes scan {
                 0% { top: 0% }
                 50% { top: 100% }
                 100% { top: 0% }
               }
            `}</style>
          </div>
        )}

      </div>
    </>
  );
}
