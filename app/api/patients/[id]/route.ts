import { dispatchApi } from '@/src/server/appApiRoutes';
export const runtime = 'nodejs';
export const GET = (request: Request): Promise<Response> => dispatchApi(request);
export const PATCH = (request: Request): Promise<Response> => dispatchApi(request);

export const POST = (request: Request): Promise<Response> => dispatchApi(request);
export const PUT = (request: Request): Promise<Response> => dispatchApi(request);
export const DELETE = (request: Request): Promise<Response> => dispatchApi(request);
export const HEAD = (request: Request): Promise<Response> => dispatchApi(request);
export const OPTIONS = (request: Request): Promise<Response> => dispatchApi(request);