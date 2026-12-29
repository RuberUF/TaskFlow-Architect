import type { Request, Response } from 'express';
import type { GetCurrentUser } from '../../application/use-cases/auth/get-current-user.js';
import type { LoginUser } from '../../application/use-cases/auth/login-user.js';
import type { RegisterUser } from '../../application/use-cases/auth/register-user.js';
import { authenticatedUserId } from '../middlewares/authenticate.js';
import { loginSchema, registerSchema } from '../validators/auth-schemas.js';
import { parse } from '../validators/parse.js';

export class AuthController {
  constructor(
    private readonly registerUser: RegisterUser,
    private readonly loginUser: LoginUser,
    private readonly getCurrentUser: GetCurrentUser,
  ) {}

  register = async (request: Request, response: Response) => {
    const result = await this.registerUser.execute(parse(registerSchema, request.body));
    response.status(201).json({ data: result });
  };

  login = async (request: Request, response: Response) => {
    const result = await this.loginUser.execute(parse(loginSchema, request.body));
    response.json({ data: result });
  };

  me = async (_request: Request, response: Response) => {
    const user = await this.getCurrentUser.execute(authenticatedUserId(response));
    response.json({ data: user });
  };
}
