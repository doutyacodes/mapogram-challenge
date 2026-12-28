// app/api/auth/google-signin/route.js
import { NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { db } from "@/utils";
import { AUTH_PROVIDERS, USERS, USER_FOLLOWED_LAYERS, LAYERS, ROLES } from "@/utils/schema/schema";
import { USER_COMMUNITY_FOLLOW } from "@/utils/schema/community_schema";
import { eq, sql, and } from "drizzle-orm";
import jwt from "jsonwebtoken";
import { clearNextAuthSession } from "@/lib/session";

export async function GET(req) {
  try {
    // The signed NextAuth token holds the user id that was looked up by Google account id
    // (jwt callback in [...nextauth]/route.js). Names and emails are never used to find
    // the account: two people can share them.
    const session = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!session?.userId) {
      return NextResponse.redirect(new URL('/auth/signup', req.url));
    }

    const [user] = await db
      .select({
        id: USERS.id,
        name: USERS.name,
        username: USERS.username,
        role_id: USERS.role_id,
        role_name: ROLES.name,
        role_display_name: ROLES.display_name,
      })
      .from(AUTH_PROVIDERS)
      .innerJoin(USERS, eq(AUTH_PROVIDERS.user_id, USERS.id))
      .innerJoin(ROLES, eq(USERS.role_id, ROLES.id))
      .where(and(eq(AUTH_PROVIDERS.provider, 'google'), eq(AUTH_PROVIDERS.user_id, session.userId)))
      .limit(1);

    if (!user) {
      const response = NextResponse.redirect(new URL('/auth/signup?error=user_not_found', req.url));
      clearNextAuthSession(response);
      return response;
    }

    // Check follow status
    const [followedLayersCount] = await db
      .select({ count: sql`count(*)` })
      .from(USER_FOLLOWED_LAYERS)
      .innerJoin(LAYERS, eq(USER_FOLLOWED_LAYERS.layer_id, LAYERS.id))
      .where(
        and(
          eq(USER_FOLLOWED_LAYERS.user_id, user.id),
          eq(LAYERS.is_permanent, false)
        )
      );

    const [followedCommunitiesCount] = await db
      .select({ count: sql`count(*)` })
      .from(USER_COMMUNITY_FOLLOW)
      .where(eq(USER_COMMUNITY_FOLLOW.user_id, user.id));

    const hasFollowedLayer = followedLayersCount.count > 0;
    const hasFollowedCommunities = followedCommunitiesCount.count > 0;

    // Generate your custom JWT token
    const tokenPayload = {
      id: user.id,
      name: user.name,
      username: user.username,
      role_id: user.role_id,
      role_name: user.role_name,
      role_display_name: user.role_display_name,
      hasFollowedLayer,
      hasFollowedCommunities,
      isGuest: false, // Important: mark as NOT guest
      isAdmin: false, // Add if you have admin logic
    };

    const token = jwt.sign(
      tokenPayload,
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    // Determine redirect URL based on onboarding status
    // let redirectUrl = '/layers/6'; // Default redirect
    // if (!hasFollowedLayer) {
    //   redirectUrl = '/onboarding/follow';
    // } else if (!hasFollowedCommunities) {
    //   redirectUrl = '/communities/select';
    // }

    const response = NextResponse.redirect(new URL('/', req.url));

    // Set your custom cookie (overwriting any guest token)
    response.cookies.set("user_token", token, {
      path: "/",
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 7, // 7 days
    });

    // From here on user_token is the login
    clearNextAuthSession(response);

    return response;
  } catch (error) {
    console.error("Google signin error:", error);
    return NextResponse.redirect(new URL('/auth/signup?error=signin_failed', req.url));
  }
}