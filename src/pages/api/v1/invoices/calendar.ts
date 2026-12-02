import { sendOk } from '@/server/http/envelope'
import { badRequest } from '@/server/http/errors'
import { readQuery } from '@/server/http/params'
import { apiRoute } from '@/server/http/route'
import { requireAccountId } from '@/server/http/session'
import { readInvoiceCalendar } from '@/server/invoices/calendar'

export default apiRoute({
  GET: async (req, res) => {
    const accountId = await requireAccountId(req)
    const year = readQuery(req, 'year') ?? ''
    const month = readQuery(req, 'month') ?? ''
    if (!/^[1-9]\d{3}$/.test(year) || !/^(?:[1-9]|1[0-2])$/.test(month)) {
      throw badRequest('Choose a valid calendar year and month.')
    }
    sendOk(res, await readInvoiceCalendar(accountId, Number(year), Number(month)))
  },
})
