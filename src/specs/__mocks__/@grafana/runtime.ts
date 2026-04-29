import { of } from 'rxjs';

const backendSrv = {
  fetch: jest.fn().mockReturnValue(of({ data: {}, status: 200, ok: true, headers: {}, statusText: 'OK' })),
};

export const getBackendSrv = jest.fn().mockReturnValue(backendSrv);

export const getTemplateSrv = () => ({
  replace: (val: any) => val,
});
