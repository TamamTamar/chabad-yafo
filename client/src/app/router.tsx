import { lazy, Suspense } from "react";
import { createBrowserRouter, Navigate } from "react-router-dom";
import ProtectedRouteAdmin from "../components/ProtectedRouteAdmin/ProtectedRouteAdmin";
import Root from "./Root";
import RouteErrorPage from "./RouteErrorPage";
import { loadAdminPasswordResetLink } from '../services/adminPasswordResetLink';

const ShifraPua = lazy(() => import("../pages/ShifraPua/ShifraPua"));
const ShifraPuaAdmin = lazy(() => import("../pages/Admin/ShifraPuaAdmin/ShifraPuaAdmin"));
const MaftirYonaPage = lazy(() => import("../pages/MaftirYona/MaftirYonaPage"));
const MaftirYonaAdmin = lazy(() => import("../pages/Admin/MaftirYonaAdmin/MaftirYonaAdmin"));
const ArbaatHaminimAdmin = lazy(() => import("../pages/Admin/ArbaatHaminimAdmin/ArbaatHaminimAdmin"));
const ArbaatHaminim = lazy(() => import("../pages/ArbaatHaminim/ArbaatHaminim"));
const AboutPage = lazy(() => import("../pages/AboutPage/AboutPage"));
const AdminDashboard = lazy(() => import("../pages/AdminDashboard/AdminDashboard"));
const CampaignDonationsAdmin = lazy(() => import("../pages/Admin/CampaignDonations/CampaignDonationsAdmin"));
const AdminLogin = lazy(() => import("../pages/AdminLogin/AdminLogin"));
const AdminForgotPassword = lazy(() => import('../pages/AdminPasswordRecovery/AdminPasswordRecovery').then(module => ({ default: module.AdminForgotPassword })));
const AdminResetPassword = lazy(() => import('../pages/AdminPasswordRecovery/AdminPasswordRecovery').then(module => ({ default: module.AdminResetPassword })));
const AdminAccount = lazy(() => import('../pages/AdminAccount/AdminAccount'));
const NotificationRecord = lazy(() => import('../features/adminNotifications/NotificationRecord'));
const DaycareEnrollmentsAdmin = lazy(() => import('../pages/Admin/DaycareEnrollments/DaycareEnrollmentsAdmin'));
const AdminNotifications = lazy(() => import('../features/adminNotifications/AdminNotifications'));
const AdminUsers = lazy(() => import('../pages/AdminUsers/AdminUsers'));
const AdminAcceptInvitation = lazy(() => import('../pages/AdminPasswordRecovery/AdminAcceptInvitation'));
const DaycareAdmin = lazy(() => import("../pages/Admin/DaycareAdmin/DaycareAdmin"));
const DaycareOnboardingAdmin = lazy(
    () => import("../pages/Admin/DaycareOnboarding/DaycareOnboardingAdmin")
);
const DaycareOnboarding = lazy(
    () => import("../pages/DaycareOnboarding/DaycareOnboarding")
);
const DaycareParentInfo = lazy(() => import("../pages/DaycareParentInfo/DaycareParentInfo"));
const DaycareRegistration = lazy(() => import("../pages/DaycareRegistration/DaycareRegistration"));
const DaycareDonations = lazy(() => import("../pages/DaycareDonations/DaycareDonations"));
const CampaignRoute = lazy(() => import("../pages/Campaign/CampaignRoute"));
const DonatePage = lazy(() => import("../pages/DonatePage/DonatePage"));
const ErrorPage = lazy(() => import("../pages/ErrorPage/ErrorPage"));
const Families = lazy(() => import("../pages/Families/Families"));
const GalleryCategoryPage = lazy(() => import("../pages/Gallery/GalleryCategoryPage"));
const GalleryPage = lazy(() => import("../pages/Gallery/GalleryPage"));
const Home = lazy(() => import("../pages/Home/Home"));
const MachatzitHashekel = lazy(() => import("../pages/MachatzitHashekel/MachatzitHashekel"));
const Hanukkah = lazy(() => import("../pages/Hanukkah/Hanukkah"));
const Kaparot = lazy(() => import("../pages/Kaparot/Kaparot"));
const PurimMatanotLaEvyonim = lazy(
    () => import("../pages/PurimMatanotLaEvyonim/PurimMatanotLaEvyonim")
);
const Taanit = lazy(() => import("../pages/Taanit/Taanit"));
const WriteToRebbe = lazy(() => import("../pages/WriteToRebbe/WriteToRebbe"));
const Yizkor = lazy(() => import("../pages/Yizkor/Yizkor"));


const SurveysAdmin = lazy(() => import("../pages/Admin/SurveysAdmin/SurveysAdmin"));
const SurveyResponses = lazy(() => import("../pages/Admin/SurveysAdmin/SurveyResponses"));
const SurveyDistribution = lazy(() => import("../pages/Admin/SurveysAdmin/SurveyDistribution"));
const SurveyAnalysis = lazy(() => import("../pages/Admin/SurveysAdmin/SurveyAnalysis"));
const SurveyEditor = lazy(() => import("../pages/Admin/SurveysAdmin/SurveyEditor"));
const SurveyAdminPreview = lazy(() => import("../pages/Admin/SurveysAdmin/SurveyAdminPreview"));
const SurveyPage = lazy(() => import("../pages/Survey/SurveyPreview"));

export const router = createBrowserRouter([
    {
        path: "/surveys/:slug",
        caseSensitive: true,
        errorElement: <RouteErrorPage />,
        element: (
            <Suspense fallback={<div role="status">טוען את השאלון…</div>}>
                <SurveyPage />
            </Suspense>
        ),
    },
    {
        path: "/daycare/onboarding/:token",
        errorElement: <RouteErrorPage />,
        element: (
            <Suspense fallback={<div aria-live="polite">טוען את מסלול ההצטרפות...</div>}>
                <DaycareOnboarding />
            </Suspense>
        ),
    },
    {
        path: "/",
        element: <Root />,
        errorElement: <RouteErrorPage />,
        children: [
            { index: true, element: <Home /> },
            { path: "campaigns/:slug", element: <CampaignRoute /> },
            { path: "hanukkah", element: <Hanukkah /> },
            { path: "shifra-pua", element: <ShifraPua /> },
            { path: 'admin/notification-record/:module/:id', element: <ProtectedRouteAdmin><NotificationRecord /></ProtectedRouteAdmin> },
            { path: 'admin/daycare-enrollments', element: <ProtectedRouteAdmin><DaycareEnrollmentsAdmin /></ProtectedRouteAdmin> },
            { path: 'admin/notifications', element: <ProtectedRouteAdmin><AdminNotifications /></ProtectedRouteAdmin> },
            { path: "admin/surveys", element: <ProtectedRouteAdmin><SurveysAdmin /></ProtectedRouteAdmin> },
            { path: "admin/surveys/:id/results", element: <ProtectedRouteAdmin><SurveyAnalysis key="overview" /></ProtectedRouteAdmin> },
            { path: "admin/surveys/:id/results/questions", element: <ProtectedRouteAdmin><SurveyAnalysis key="questions" questions /></ProtectedRouteAdmin> },
            { path: "admin/surveys/:id/results/submissions", element: <ProtectedRouteAdmin><SurveyResponses /></ProtectedRouteAdmin> },
            { path: "admin/surveys/:id/distribution", element: <ProtectedRouteAdmin><SurveyDistribution /></ProtectedRouteAdmin> },
            { path: "admin/surveys/:id/edit", element: <ProtectedRouteAdmin><SurveyEditor /></ProtectedRouteAdmin> },
            { path: "admin/surveys/:id/preview", element: <ProtectedRouteAdmin><SurveyAdminPreview /></ProtectedRouteAdmin> },
            { path: "admin/shifra-pua", element: <ProtectedRouteAdmin><ShifraPuaAdmin /></ProtectedRouteAdmin> },
            { path: "maftir-yona", element: <MaftirYonaPage /> },
            { path: "admin/campaign-donations", element: <ProtectedRouteAdmin><CampaignDonationsAdmin /></ProtectedRouteAdmin> },
            { path: "admin", element: <Navigate to="/admin/dashboard" replace /> },
            { path: "admin/maftir-yona", element: <ProtectedRouteAdmin><MaftirYonaAdmin /></ProtectedRouteAdmin> },
            { path: "arbaat-haminim", element: <ArbaatHaminim /> },
            { path: "admin/arbaat-haminim", element: <ProtectedRouteAdmin><ArbaatHaminimAdmin /></ProtectedRouteAdmin> },
            { path: "purim", element: <PurimMatanotLaEvyonim /> },
            { path: "machatzit-hashekel", element: <MachatzitHashekel /> },
            { path: "kaparot", element: <Kaparot /> },
            { path: "taanit", element: <Taanit /> },
            { path: "yizkor", element: <Yizkor /> },
            { path: "*", element: <ErrorPage /> },
            {
                path: "families", element: <Families />
            },
            {
                path: "daycare-registration", element: <DaycareRegistration />
            },
            {
                path: "daycare-donations", element: <DaycareDonations />
            },
            {
                path: "daycare-donations/:ambassadorLink",
                element: <DaycareDonations />
            },
            {
                path: "daycare-parent-info", element: <DaycareParentInfo />
            },
            {
                path: "daycare-enrollment",
                element: <Navigate to="/daycare-registration#daycare-form" replace />
            },
            {
                path: "admin/dashboard",
                element: (
                    <ProtectedRouteAdmin>
                        <AdminDashboard />
                    </ProtectedRouteAdmin>
                ),
            },
            {
                path: "admin/daycare",
                element: (
                    <ProtectedRouteAdmin>
                        <DaycareAdmin />
                    </ProtectedRouteAdmin>
                ),
            },
            {
                path: "admin/daycare-onboarding/:id",
                element: (
                    <ProtectedRouteAdmin>
                        <DaycareOnboardingAdmin />
                    </ProtectedRouteAdmin>
                ),
            },
            {
                path: "admin/login", element: < AdminLogin />
            },
            { path: 'admin/forgot-password', element: <AdminForgotPassword /> },
            { path: 'admin/reset-password', loader: loadAdminPasswordResetLink, element: <AdminResetPassword /> },
            { path: 'admin/account', element: <ProtectedRouteAdmin><AdminAccount /></ProtectedRouteAdmin> },
            { path: 'admin/users', element: <ProtectedRouteAdmin><AdminUsers /></ProtectedRouteAdmin> },
            { path: 'admin/accept-invitation', loader: loadAdminPasswordResetLink, element: <AdminAcceptInvitation /> },
            {
                path: "gallery",
                element: <GalleryPage />,
            },
            {
                path: "gallery/:categoryId",
                element: <GalleryCategoryPage />,
            },
            {
                path: "donate",
                element: <DonatePage/>,
            },
            {
                path: "about",
                element: <AboutPage/>,
            },
            {
                path: "write-to-rebbe",
                element: <WriteToRebbe />,
            },
           

     
        ],
    },
]);
