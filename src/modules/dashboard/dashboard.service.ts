import { prisma } from '../../config/database.ts';

export const getDashboardStats = async () => {
  const [
    totalUsers,
    totalActiveUsers,
    totalBlockedUsers,
    totalMovies,
    totalPublishedMovies,
    totalUnpublishedMovies,
    totalMovieViews,
    totalDownloads,
    newUsers,
    newMovies,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { status: 'ACTIVE' } }),
    prisma.user.count({ where: { status: 'BLOCKED' } }),
    prisma.movie.count(),
    prisma.movie.count({ where: { isPublished: true } }),
    prisma.movie.count({ where: { isPublished: false } }),
    prisma.movieView.count(),
    prisma.downloadLog.count(),
    prisma.user.count({ where: { createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } } }),
    prisma.movie.count({ where: { createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } } }),
  ]);
  return {
    totalUsers,
    totalActiveUsers,
    totalBlockedUsers,
    totalMovies,
    totalPublishedMovies,
    totalUnpublishedMovies,
    totalMovieViews,
    totalDownloads,
    newUsersLast30Days: newUsers,
    newMoviesLast30Days: newMovies,
  };
};
